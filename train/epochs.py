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


def chunks(tokens, bounds, pad):
    """Adjacent chunks share one character, never a prediction target."""
    targets = np.diff(bounds) - 1
    lengths = (targets + tf.T - 1) // tf.T
    rows = np.full((int(lengths.sum()), tf.T + 1), pad, dtype=np.uint8)
    index = 0
    for left, right in zip(bounds[:-1], bounds[1:]):
        for start in range(left, right - 1, tf.T):
            part = tokens[start:min(right, start + tf.T + 1)]
            rows[index, :len(part)] = part
            index += 1
    counts = (rows[:, 1:] != pad).sum(axis=1)
    if index != len(rows) or counts.sum() != targets.sum() or counts.min() < 1:
        raise ValueError('Incomplete segment coverage')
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
    batches = []
    for group in np.unique(bins):
        length = 32 * (int(group)+1)
        size = batch_size * tf.T // length
        ids = order[bins == group]
        batches.extend((ids[i:i+size], length) for i in range(0, len(ids), size))
    np.random.default_rng([train.SEED, epoch, 1]).shuffle(batches)
    rows, lengths = zip(*batches)
    return np.concatenate(rows), np.cumsum([0]+list(map(len, rows))), np.asarray(lengths)


def save(path, data):
    tmp = path.with_suffix(path.suffix + '.tmp')
    tmp.write_bytes(data)
    tmp.replace(path)


def write_json(path, obj):
    save(path, (json.dumps(obj, ensure_ascii=False, indent=2, allow_nan=False) + '\n').encode())


def evaluate(torch, weights, pos, rows, pad):
    # Fixed sample of the supplied rows. Normal epochs use training rows,
    # compare.py supplies separate validation books.
    sample = np.random.default_rng(101).choice(len(rows), min(len(rows), 1024), replace=False)
    correct = total = 0
    loss_sum = 0.
    with torch.no_grad():
        for start in range(0, len(sample), 16):
            batch = torch.as_tensor(rows[sample[start:start+16]], device='cuda', dtype=torch.long)
            logits = cuda_train.logits_for(weights, batch.T, pos)
            labels = batch[:, 1:]
            active = labels != pad
            correct += ((logits.argmax(-1) == labels) & active).sum().item()
            total += active.sum().item()
            loss_sum += torch.nn.functional.cross_entropy(
                logits.flatten(0, 1), labels.reshape(-1), ignore_index=pad, reduction='sum'
            ).item()
    return dict(sample_loss=loss_sum/total, sample_accuracy=correct/total, sample_targets=total)


def run(tokens, bounds, alphabet, root, epochs, resume=False, *, stop_step=None,
        layers=1, width=tf.D, batch_size=BATCH, bucket=False):
    if layers not in (1, 2) or width not in (192, 256) or batch_size < 1:
        raise ValueError('Invalid training configuration')
    torch = cuda_train.require_cuda()
    pad = len(alphabet)
    rows, counts = chunks(tokens, bounds, pad)
    plan = batch_plan(counts, 1, batch_size, bucket)
    steps = len(plan[2])
    pairs = int(counts.sum())
    digest = hashlib.sha256(tokens)
    digest.update(bounds.tobytes())
    config = dict(version=1, alphabet=alphabet, dataset=digest.hexdigest(), context=tf.T,
                  width=width, seed=train.SEED, batch=batch_size, lr=LR, steps=steps, targets=pairs,
                  chunks=len(rows), torch=str(torch.__version__), numpy=np.__version__)
    if layers != 1 or bucket:
        config.update(version=2, layers=layers, bucket=bucket)
    state_path = root / 'latest.pt'
    root.mkdir(parents=True, exist_ok=True)
    if not resume and any(root.iterdir()):
        raise FileExistsError(f'Use --resume or choose a new output directory: {root}')
    pos = torch.as_tensor(tf.positions(width), device='cuda')
    weights = [torch.tensor(w, device='cuda', requires_grad=True)
               for w in tf.init(pad, train.SEED, layers=layers, width=width)]
    optimizer = torch.optim.Adam(weights, lr=LR, fused=True)
    epoch, cursor, seen, loss_sum, history = 1, 0, 0, 0., []
    if resume:
        saved = torch.load(state_path, map_location='cpu', weights_only=True)
        if saved['config'] != config:
            raise ValueError('Dataset, software or training configuration changed')
        with torch.no_grad():
            for dst, src in zip(weights, saved['weights'], strict=True):
                dst.copy_(src)
        optimizer.load_state_dict(saved['adam'])
        torch.set_rng_state(saved['cpu_rng'])
        torch.cuda.set_rng_state(saved['cuda_rng'])
        epoch, cursor = saved['epoch'], saved['cursor']
        history, seen, loss_sum = saved['history'], saved['seen'], saved['loss_sum']
        if (len(history) != epoch-1 or not 0 <= cursor < steps or
                any(s['step'].item() != (epoch-1)*steps+cursor for s in optimizer.state.values())):
            raise ValueError('Checkpoint cursor mismatch')
        del saved
    else:
        torch.manual_seed(train.SEED)
        write_json(root/'config.json', config)
    print(torch.cuda.get_device_name(), 'epoch', epoch, 'batch', cursor, 'target', epochs,
          'steps/epoch', steps, 'targets/epoch', pairs, flush=True)
    started = perf_counter()
    initial_step = (epoch-1)*steps + cursor
    while epoch <= epochs:
        order, offsets, lengths = plan if epoch == 1 else batch_plan(counts, epoch, batch_size, bucket)
        if seen != counts[order[:offsets[cursor]]].sum():
            raise ValueError('Checkpoint target count mismatch')
        batch_counts = np.add.reduceat(counts[order], offsets[:-1])
        losses = []
        sizes = []
        for step in range(cursor + 1, steps + 1):
            indices = order[offsets[step-1]:offsets[step]]
            batch = torch.from_numpy(rows[indices, :lengths[step-1]+1].T).to(
                'cuda', dtype=torch.long, non_blocking=True)
            optimizer.zero_grad(set_to_none=True)
            loss = cuda_train.objective(weights, batch, pos)
            loss.backward()
            optimizer.step()
            losses.append(loss.detach())
            sizes.append(batch_counts[step-1])
            global_step = (epoch-1)*steps + step
            done = step == steps
            if not (done or step % SAVE_STEPS == 0 or global_step in (100, stop_step)):
                continue
            values = torch.stack(losses).cpu().numpy()
            if not np.isfinite(values).all() or not all(w.isfinite().all().item() for w in weights):
                raise FloatingPointError(f'Non-finite training state at {global_step}')
            loss_sum += float(np.dot(values, sizes))
            seen += int(sum(sizes))
            losses.clear()
            sizes.clear()
            average = loss_sum / seen
            if done:
                if seen != pairs:
                    raise ValueError('Incomplete epoch')
                metrics = evaluate(torch, weights, pos, rows, pad)
                model = train.model_bytes([w.detach().cpu().numpy() for w in weights], alphabet)
                save(root/f'epoch-{epoch:03}.bin', model)
                history.append(dict(epoch=epoch, step=global_step, train_loss=average,
                                    sha256=hashlib.sha256(model).hexdigest(), **metrics))
                write_json(root/'metrics.json', history)
                print(history[-1], flush=True)
            state = dict(config=config, epoch=epoch+int(done), cursor=0 if done else step,
                         seen=0 if done else seen, loss_sum=0. if done else loss_sum,
                         history=history, weights=[w.detach() for w in weights],
                         adam=optimizer.state_dict(), cpu_rng=torch.get_rng_state(),
                         cuda_rng=torch.cuda.get_rng_state())
            tmp = root/'latest.tmp'
            torch.save(state, tmp)
            tmp.replace(state_path)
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
        epoch, cursor, seen, loss_sum = epoch+1, 0, 0, 0.


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--epochs', required=True, type=int, help='Total desired epochs, including completed epochs')
    parser.add_argument('--out', required=True, type=Path)
    parser.add_argument('--resume', action='store_true')
    parser.add_argument('--layers', type=int, choices=(1, 2), default=1)
    parser.add_argument('--width', type=int, choices=(192, 256), default=tf.D)
    parser.add_argument('--batch-size', type=int, default=BATCH)
    parser.add_argument('--bucket', action='store_true', help='Group rows by length in 32-character bins')
    args = parser.parse_args()
    if args.epochs < 1:
        parser.error('--epochs must be positive')
    run(*ndl.dataset(), args.out, args.epochs, args.resume, layers=args.layers,
        width=args.width, batch_size=args.batch_size, bucket=args.bucket)
