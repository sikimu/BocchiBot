"""Train on every NDL next-character pair once per epoch, with resumable Adam."""
import argparse
import hashlib
import json
import sys
from datetime import datetime
from pathlib import Path
from time import perf_counter

if __name__ == '__main__':
    sys.path.insert(0, str(Path(__file__).resolve().parent))

import train
import ndl
import cuda_train
import transformer as tf
import numpy as np

BATCH = 4
LR = .001
SAVE_STEPS = 5000
FIRST_SAVE = 100
_UNSPECIFIED = object()  # Standalone resumes inherit the source from the checkpoint.


def chunks(tokens, bounds, pad):
    """Adjacent chunks share one character, never a prediction target."""
    targets = np.diff(bounds) - 1
    if (not len(targets) or targets.min() < 1 or bounds[0] != 0 or bounds[-1] != len(tokens)
            or tokens.max() >= pad):
        raise ValueError('Incomplete segment coverage')
    # Only the last row of each segment can be short. At that boundary
    # advance one extra character so the next row starts in the next segment.
    last = np.cumsum((targets + tf.T - 1) // tf.T) - 1
    counts = np.full(last[-1]+1, tf.T, dtype=np.int64)
    counts[last] = (targets-1) % tf.T + 1
    strides = counts.copy()
    strides[last] += 1
    starts = np.cumsum(strides) - strides
    # The window view is virtual. Materialize only the selected rows, then
    # mask the tails before the rows are exposed to the training loop.
    padded = np.pad(tokens, (0, tf.T-1), constant_values=pad)
    rows = np.lib.stride_tricks.sliding_window_view(padded, tf.T+1)[starts]
    tails = rows[last]
    tails[np.arange(tf.T+1) > counts[last, None]] = pad
    rows[last] = tails
    return rows, counts


def order_for(size, epoch):
    # The permutation is independent of process lifetime and of the target
    # epoch count. A checkpoint needs just its epoch number and batch cursor.
    return np.random.default_rng([train.SEED, epoch]).permutation(size)


def batch_plan(counts, epoch, batch_size, bucket):
    """Return shuffled row IDs, batch boundaries and padded sequence lengths."""
    order = order_for(len(counts), epoch)
    if not bucket:
        bounds = np.append(np.arange(0, len(order), batch_size), len(order))
        return order, bounds, np.full(len(bounds)-1, tf.T)

    # Keep approximately the same number of tokens per update. Shuffle both
    # within each bin and between batches so the optimizer sees mixed lengths.
    bins = (counts[order]-1)//32
    groups, sizes, lengths = [], [], []
    for group in np.unique(bins):
        length = 32 * (int(group)+1)
        size = batch_size * tf.T // length
        ids = order[bins == group]
        groups.append(ids)
        sizes.append(np.diff(np.append(np.arange(0, len(ids), size), len(ids))))
        lengths.append(np.full(len(sizes[-1]), length))
    # Shuffle batch IDs, preserving the original RNG sequence. Each batch
    # moves as a unit, with the same offset for all of its rows.
    sizes = np.concatenate(sizes)
    starts = np.cumsum(sizes) - sizes
    shuffle = np.random.default_rng([train.SEED, epoch, 1]).permutation(len(sizes))
    sizes = sizes[shuffle]
    offsets = np.append(0, np.cumsum(sizes))
    indices = np.arange(len(order)) + np.repeat(starts[shuffle]-offsets[:-1], sizes)
    return np.concatenate(groups)[indices], offsets, np.concatenate(lengths)[shuffle]


class PreparedData:
    """CPU inputs shared by all trials on the exact same training split."""
    def __init__(self, tokens, bounds, alphabet):
        self.alphabet = alphabet
        digest = hashlib.sha256(tokens)
        digest.update(bounds.tobytes())
        self.digest = digest.hexdigest()
        self.rows, self.counts = chunks(tokens, bounds, len(alphabet))
        self.targets = int(self.counts.sum())
        self._plans = {}

    def first_plan(self, batch_size, bucket):
        # Comparisons start each model at epoch 1. Later epochs must reshuffle.
        if batch_size < 1:
            raise ValueError('Invalid batch size')
        key = batch_size, bucket
        if key not in self._plans:
            self._plans[key] = batch_plan(self.counts, 1, batch_size, bucket)
        return self._plans[key]

    def config(self, *, layers=1, width=tf.D, batch_size=BATCH, bucket=False, fast=False, lr=LR):
        if layers not in (1, 2) or width not in (192, 256) or not np.isfinite(lr) or lr <= 0:
            raise ValueError('Invalid training configuration')
        steps = len(self.first_plan(batch_size, bucket)[2])
        config = dict(version=1, alphabet=self.alphabet, dataset=self.digest, context=tf.T,
                      width=width, seed=train.SEED, batch=batch_size, lr=lr, steps=steps,
                      targets=self.targets, chunks=len(self.rows), numpy=np.__version__)
        if layers != 1 or bucket:
            config.update(version=2, layers=layers, bucket=bucket)
        if fast:
            config.update(version=3, fast=True)
        return config


def save(path, data):
    tmp = path.with_suffix(path.suffix + '.tmp')
    tmp.write_bytes(data)
    tmp.replace(path)


def write_json(path, obj):
    save(path, (json.dumps(obj, ensure_ascii=False, indent=2, allow_nan=False) + '\n').encode())


def check_restart(root, config):
    """Only retry an interrupted comparison before its first committed checkpoint."""
    files = {path.name for path in root.iterdir()}
    if files <= {'config.json.tmp'}:
        return  # Interrupted while creating the initial configuration.
    allowed = {'config.json', 'config.json.tmp', 'latest.tmp'}
    if config['steps'] <= FIRST_SAVE:
        # A short run exports its first epoch *before* committing latest.pt.
        allowed.update({'epoch-001.bin.tmp', 'epoch-001.bin', 'metrics.json.tmp', 'metrics.json'})
    if (files - allowed or 'config.json' not in files
            or json.loads((root/'config.json').read_text('utf8')) != config):
        raise ValueError('Unexpected files or changed configuration before the first checkpoint')
    if 'epoch-001.bin' in files:
        _, digest = train.load_model(root/'epoch-001.bin', config['alphabet'],
                                     layers=config.get('layers', 1), width=config['width'])
        if 'metrics.json' in files:
            history = json.loads((root/'metrics.json').read_text('utf8'))
            if (not isinstance(history, list) or len(history) != 1 or not isinstance(history[0], dict)
                    or history[0].get('epoch') != 1 or history[0].get('step') != config['steps']
                    or history[0].get('sha256') != digest):
                raise ValueError('First export does not match the saved metrics')
    elif 'metrics.json' in files or 'metrics.json.tmp' in files:
        raise ValueError('Missing first export before the first checkpoint')


def estimate_seconds(steps):
    """Scale the v13 training times by updates, excluding held-out evaluation."""
    path = Path(__file__).with_name('v13-comparison.json')
    if not path.is_file():
        return None
    rates = {r['model']: r['seconds']/r['steps'] for r in json.loads(path.read_text('utf8'))}
    if any(name.removesuffix('-qkv') not in rates for name in steps):
        return None
    # Cached trials use the uncached baseline until there are comparable timings.
    return round(sum(count*rates[name.removesuffix('-qkv')] for name, count in steps.items()), 1)


def qkv_cache_bytes(alphabet, width):
    return (len(alphabet)+1)*tf.T*3*width*np.dtype(np.float32).itemsize


def preview(data, config, epochs, progress=None):
    """Estimate a standalone run without importing torch or opening a checkpoint."""
    done = 0
    if progress is not None and progress.is_file():
        done = json.loads(progress.read_text('utf8'))['global_step']
    batch, bucket = config['batch'], config.get('bucket', False)
    _, offsets, lengths = data.first_plan(batch, bucket)
    slots = int(np.dot(np.diff(offsets), lengths))
    remaining = max(0, epochs*config['steps'] - done)
    seconds = None
    if config.get('layers') == 2 and config['width'] == 192 and bucket:
        name = 'last' if config.get('last_block_only') else 'all'
        name += f'-b{batch}' + ('-fast' if config.get('fast') else '')
        if name == 'all-b4' and 'init_sha256' not in config:
            name = 'base'
        seconds = estimate_seconds({name: remaining})
    return dict(epochs=epochs, targets_per_epoch=data.targets, padding_per_epoch=slots-data.targets,
                steps_per_epoch=config['steps'], completed_steps=done, remaining_steps=remaining,
                estimated_training_seconds=seconds,
                qkv_cache_bytes=qkv_cache_bytes(data.alphabet, config['width']) if config.get('cache_frozen_qkv') else 0)


def evaluate(torch, weights, pos, rows, pad):
    # Fixed sample of the supplied rows. Normal epochs use training rows,
    # compare.py supplies separate validation books.
    sample = np.random.default_rng(101).choice(len(rows), min(len(rows), 1024), replace=False)
    inputs = torch.as_tensor(rows[sample], device=pos.device, dtype=torch.long)
    results = []
    with torch.no_grad():
        for batch in inputs.split(16):
            logits = cuda_train.logits_for(weights, batch.T, pos)
            labels = batch[:, 1:]
            active = labels != pad
            hits = ((logits.argmax(-1) == labels) & active).sum()
            loss = torch.nn.functional.cross_entropy(
                logits.flatten(0, 1), labels.reshape(-1), ignore_index=pad, reduction='sum'
            )
            results.append((hits, active.sum(), loss))
    # Transfer once, then preserve the original Python accumulation order.
    # Each count is at most 16 * 256, exactly representable in float32.
    metrics = torch.stack([torch.stack(col) for col in zip(*results)], dim=1)
    correct = total = 0
    loss_sum = 0.
    for hits, count, loss in metrics.cpu().tolist():
        correct += int(hits)
        total += int(count)
        loss_sum += loss
    return dict(sample_loss=loss_sum/total, sample_accuracy=correct/total, sample_targets=total)


def run(tokens, bounds, alphabet, root, epochs, resume=False, **options):
    result = run_prepared(PreparedData(tokens, bounds, alphabet), root, epochs, resume, **options)
    if options.get('plan_only'):
        return result


def run_prepared(data, root, epochs, resume=False, *, stop_step=None,
                 layers=1, width=tf.D, batch_size=BATCH, bucket=False, fast=False, lr=LR,
                 init_from=None, last_block_only=False, restart_uncheckpointed=False,
                 expected_source=_UNSPECIFIED, cache_frozen_qkv=False, plan_only=False):
    config = data.config(layers=layers, width=width, batch_size=batch_size, bucket=bucket, fast=fast, lr=lr)
    if resume and init_from is not None:
        raise ValueError('Use --init-from only on the first run, not with --resume')
    if last_block_only and (layers != 2 or (init_from is None and not resume)):
        raise ValueError('--last-block-only requires a trained two-layer model')
    if cache_frozen_qkv and not last_block_only:
        raise ValueError('--cache-frozen-qkv requires --last-block-only')
    alphabet = data.alphabet
    pad = len(alphabet)
    rows, counts = data.rows, data.counts
    plan = data.first_plan(batch_size, bucket)
    steps, pairs = config['steps'], data.targets
    if not plan_only:
        if not resume and root.exists() and any(root.iterdir()) and not restart_uncheckpointed:
            raise FileExistsError(f'Use --resume or choose a new output directory: {root}')
        torch = cuda_train.require_cuda()
        config['torch'] = str(torch.__version__)
    if resume:
        if plan_only:
            if not (root/'latest.pt').is_file():
                raise ValueError('Missing checkpoint')
            previous = json.loads((root/'config.json').read_text('utf8'))
            previous.pop('torch', None)
        else:
            saved = torch.load(root/'latest.pt', map_location='cpu', weights_only=True)
            initial, previous = saved['weights'], saved['config']
        source = previous.get('init_sha256')
    elif init_from is not None:
        initial, source = train.load_model(init_from, alphabet, layers=layers, width=width)
    else:
        source = None
        if not plan_only:
            initial = tf.init(pad, train.SEED, layers=layers, width=width)
    if expected_source is not _UNSPECIFIED and expected_source != source:
        raise ValueError('Comparison base model changed')
    if source:
        config.update(version=3, init_sha256=source, last_block_only=last_block_only)
    if cache_frozen_qkv:
        config.update(version=4, cache_frozen_qkv=True)
    if resume and (previous != config or (last_block_only and not source)):
        raise ValueError('Dataset, software or training configuration changed')
    if plan_only:
        return preview(data, config, epochs, root/'progress.json' if resume else None)
    if restart_uncheckpointed:
        check_restart(root, config)
    if resume and expected_source is not _UNSPECIFIED and saved['epoch'] > epochs:
        # Validation was interrupted after saving. No optimizer or cache is
        # needed, and a later checkpoint must not be scored as epoch one.
        if saved['epoch'] != epochs+1 or saved['cursor'] != 0 or len(saved['history']) != epochs:
            raise ValueError('Checkpoint exceeds the comparison run')
        return [w.to('cuda') for w in initial], saved['history'], saved['elapsed_seconds']
    pos = torch.as_tensor(tf.positions(width), device='cuda')
    # E and the first four matrices form a frozen prefix when fine-tuning.
    # No gradients, Adam state or backward pass are needed for that prefix.
    first = 5 if last_block_only else 0
    weights = [torch.as_tensor(w, device='cuda').requires_grad_(i >= first)
               for i, w in enumerate(initial)]
    optimizer = torch.optim.Adam(weights[first:], lr=lr, fused=True, capturable=fast)
    epoch, cursor, seen, loss_sum, history = 1, 0, 0, 0., []
    prior_seconds = 0.
    train_seconds, peak_bytes = 0., 0
    if resume:
        optimizer.load_state_dict(saved['adam'])
        torch.set_rng_state(saved['cpu_rng'])
        torch.cuda.set_rng_state(saved['cuda_rng'])
        epoch, cursor = saved['epoch'], saved['cursor']
        prior_seconds = saved.get('elapsed_seconds', 0.)
        history, seen, loss_sum = saved['history'], saved['seen'], saved['loss_sum']
        if cursor:
            # Older checkpoints have no separate training time. Do not report
            # throughput for a complete epoch using only the remaining steps.
            train_seconds = saved.get('train_seconds')
            peak_bytes = saved.get('peak_bytes', 0)
        if (len(history) != epoch-1 or not 0 <= cursor < steps or
                any(s['step'].item() != (epoch-1)*steps+cursor for s in optimizer.state.values())):
            raise ValueError('Checkpoint cursor mismatch')
        del saved
    else:
        torch.manual_seed(train.SEED)
        root.mkdir(parents=True, exist_ok=True)
        write_json(root/'config.json', config)
    print(torch.cuda.get_device_name(), 'epoch', epoch, 'batch', cursor, 'target', epochs,
          'steps/epoch', steps, 'targets/epoch', pairs, flush=True)
    torch.cuda.reset_peak_memory_stats()
    started = timed_start = perf_counter()
    if epoch <= epochs:
        update = cuda_train.training_step(weights, pos, optimizer, graph_batch=batch_size if fast else None,
                                          cache_frozen_qkv=cache_frozen_qkv)
    initial_step = (epoch-1)*steps + cursor
    while epoch <= epochs:
        order, offsets, lengths = plan if epoch == 1 else batch_plan(counts, epoch, batch_size, bucket)
        if seen != counts[order[:offsets[cursor]]].sum():
            raise ValueError('Checkpoint target count mismatch')
        batch_counts = np.add.reduceat(counts[order], offsets[:-1])
        # Stage a shuffled epoch once as uint8 (~67 MB for NDL). Slice on
        # device, widening to long only for the current update.
        if fast:
            staged = torch.from_numpy(rows[order]).to('cuda')
        losses = []
        window_start = cursor
        for step in range(cursor + 1, steps + 1):
            span = slice(offsets[step-1], offsets[step])
            end = lengths[step-1]+1
            if fast:
                batch = staged[span, :end]
            else:
                batch = torch.from_numpy(rows[order[span], :end]).to(
                    'cuda', dtype=torch.long, non_blocking=True)
            losses.append(update(batch))
            global_step = (epoch-1)*steps + step
            done = step == steps
            if not (done or step % SAVE_STEPS == 0 or global_step in (FIRST_SAVE, stop_step)):
                continue
            valid = torch.stack([w.isfinite().all() for w in weights]).all()
            values = torch.stack(losses).cpu().numpy()
            if not np.isfinite(values).all() or not valid.item():
                raise FloatingPointError(f'Non-finite training state at {global_step}')
            # The preceding device reads synchronize the updates. Count staging,
            # QKV setup and graph capture, excluding evaluation and checkpoint I/O.
            if train_seconds is not None:
                train_seconds += perf_counter() - timed_start
            peak_bytes = max(peak_bytes, torch.cuda.max_memory_allocated())
            sizes = batch_counts[window_start:step]
            loss_sum += float(np.dot(values, sizes))
            seen += int(sizes.sum())
            losses.clear()
            window_start = step
            average = loss_sum / seen
            if done:
                if seen != pairs:
                    raise ValueError('Incomplete epoch')
                metrics = evaluate(torch, weights, pos, rows, pad)
                if train_seconds is not None:
                    metrics['training'] = dict(seconds=train_seconds, targets_per_second=pairs/train_seconds,
                                               peak_allocated_bytes=peak_bytes)
                model = train.model_bytes([w.detach().cpu().numpy() for w in weights], alphabet)
                save(root/f'epoch-{epoch:03}.bin', model)
                history.append(dict(epoch=epoch, step=global_step, train_loss=average,
                                    sha256=hashlib.sha256(model).hexdigest(), **metrics))
                write_json(root/'metrics.json', history)
                print(history[-1], flush=True)
            state = dict(config=config, epoch=epoch+int(done), cursor=0 if done else step,
                         seen=0 if done else seen, loss_sum=0. if done else loss_sum,
                         train_seconds=0. if done else train_seconds, peak_bytes=0 if done else peak_bytes,
                         elapsed_seconds=prior_seconds + (perf_counter() - started),
                         history=history, weights=[w.detach() for w in weights],
                         adam=optimizer.state_dict(), cpu_rng=torch.get_rng_state(),
                         cuda_rng=torch.cuda.get_rng_state())
            tmp = root/'latest.tmp'
            torch.save(state, tmp)
            tmp.replace(root/'latest.pt')
            elapsed = perf_counter() - started
            rate = elapsed / (global_step - initial_step)
            status = dict(updated=datetime.now().astimezone().isoformat(timespec='seconds'),
                          completed=len(history), target=epochs, epoch=epoch, batch=step,
                          batches=steps, global_step=global_step, train_loss=average,
                          targets=seen, ms_per_step=rate*1000, eta_seconds=round(rate*(epochs*steps-global_step)))
            write_json(root/'progress.json', status)
            print(json.dumps(status), flush=True)
            if stop_step == global_step:
                return
            torch.cuda.reset_peak_memory_stats()
            timed_start = perf_counter()
        if fast:
            del batch, staged
        epoch, cursor, seen, loss_sum = epoch+1, 0, 0, 0.
        train_seconds, peak_bytes = 0., 0
    # Keep the final weights on device for compare.py. No need to load
    # the weights and Adam state back from disk to evaluate the same model.
    return [w.detach() for w in weights], history, prior_seconds + (perf_counter() - started)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--epochs', required=True, type=int, help='Total desired epochs, including completed epochs')
    parser.add_argument('--out', type=Path, help='Output directory (required for training or resume)')
    parser.add_argument('--plan', action='store_true', help='Show workload and time estimate without training or CUDA')
    parser.add_argument('--resume', action='store_true')
    parser.add_argument('--layers', type=int, choices=(1, 2), default=1)
    parser.add_argument('--width', type=int, choices=(192, 256), default=tf.D)
    parser.add_argument('--batch-size', type=int, default=BATCH)
    parser.add_argument('--bucket', action='store_true', help='Group rows by length in 32-character bins')
    parser.add_argument('--fast', action='store_true', help='Stage rows on GPU and replay full batches with CUDA Graphs')
    parser.add_argument('--lr', type=float, default=LR, help='Adam learning rate (default: 0.001)')
    parser.add_argument('--init-from', type=Path, help='Start from a compatible TRF2 model with fresh Adam state')
    parser.add_argument('--last-block-only', action='store_true', help='Fine-tune only block 2 and the output matrix')
    parser.add_argument('--cache-frozen-qkv', action='store_true',
                        help='Precompute the frozen first projection with --last-block-only')
    args = parser.parse_args()
    if args.epochs < 1:
        parser.error('--epochs must be positive')
    if args.out is None and (args.resume or not args.plan):
        parser.error('--out is required for training or resume')
    result = run(*ndl.dataset(), args.out, args.epochs, args.resume, layers=args.layers,
                 width=args.width, batch_size=args.batch_size, bucket=args.bucket, fast=args.fast, lr=args.lr,
                 init_from=args.init_from, last_block_only=args.last_block_only,
                 cache_frozen_qkv=args.cache_frozen_qkv, plan_only=args.plan)
    if args.plan:
        print(json.dumps(result, indent=2))
