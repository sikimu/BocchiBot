"""Compare training configurations on the same subset, holding out whole books."""
import argparse
import gc
import hashlib
import json
from pathlib import Path
import sys
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parent))
import epochs
import ndl
import train
import transformer as tf
import numpy as np


def split(limit):
    tokens, bounds, alphabet = ndl.dataset()
    with zipfile.ZipFile(ndl.SOURCE) as archive:
        sources = json.loads(archive.read('data/sources.json'))
    books = np.asarray([entry['file'] for entry in sources])
    rng = np.random.default_rng(101)
    held_out = rng.choice(np.unique(books), 96, replace=False)
    test = np.isin(books, held_out)

    def subset(indices):
        parts = [tokens[bounds[i]:bounds[i+1]] for i in indices]
        return np.concatenate(parts), np.cumsum([0]+list(map(len, parts)))

    validation, _ = epochs.chunks(*subset(np.flatnonzero(test)), len(alphabet))
    train_ids = rng.permutation(np.flatnonzero(~test))[:limit]
    return (*subset(train_ids), alphabet), validation


def context_check(torch, weights, pos, validation, pad):
    """Score the last eight targets at unchanged positions, with/without the first half."""
    full = validation[validation[:, -1] != pad]
    ids = np.random.default_rng(205).choice(len(full), min(2048, len(full)), replace=False)
    sample = torch.as_tensor(full[ids], device=pos.device, dtype=torch.long)
    with torch.no_grad():
        predictions = []
        for length in (256, 128):
            inputs = sample[:, -length-1:]
            predictions.append(torch.cat([
                epochs.cuda_train.logits_for(weights, b.T, pos[-length:], tail=8).argmax(-1)
                for b in inputs.split(32)]))
        all_text, suffix = predictions
        labels = sample[:, -8:]
        stats = torch.stack([all_text != suffix, all_text == labels, suffix == labels])
        changed, full_acc, suffix_acc = stats.float().mean((1, 2)).tolist()
        return dict(targets=all_text.numel(), changed=changed,
                    full_accuracy=full_acc, suffix_accuracy=suffix_acc)


BASE = dict(layers=2, width=192, batch_size=4, bucket=True)


def trials(fine_tune):
    if fine_tune:
        for batch, fast, last_only in [(4, False, False), (8, True, False),
                                       (8, False, True), (8, True, True), (16, True, True)]:
            name = ('last' if last_only else 'all') + f'-b{batch}' + ('-fast' if fast else '')
            yield name, dict(BASE, batch_size=batch, fast=fast, lr=.0003, last_block_only=last_only)
    else:
        for layers, width, batch, bucket in [
                (1, 256, 4, False), (1, 256, 4, True), (1, 256, 8, True),
                (2, 192, 4, True), (2, 192, 8, True), (2, 256, 4, True)]:
            yield f'l{layers}-w{width}-b{batch}-bucket{int(bucket)}', dict(
                layers=layers, width=width, batch_size=batch, bucket=bucket)


def check_first_epoch(history, steps, digest):
    if (not history or history[0]['epoch'] != 1 or history[0]['step'] != steps
            or history[0]['sha256'] != digest):
        raise ValueError('Model does not match the completed first epoch')


def verified_base(path, data):
    # A distributed model might already have seen our evaluation books.
    # Require the original training split, recipe and exported epoch hash.
    config = json.loads((path/'config.json').read_text(encoding='utf8'))
    config.pop('torch', None)  # TRF2 contains no optimizer or CUDA state.
    if config != data.config(**BASE):
        raise ValueError('Base training split or configuration changed')
    history = json.loads((path/'metrics.json').read_text(encoding='utf8'))
    model = path/'epoch-001.bin'
    _, digest = train.load_model(model, data.alphabet, layers=BASE['layers'], width=BASE['width'])
    check_first_epoch(history, config['steps'], digest)
    return model, digest


def file_digest(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def completed_trials(root, manifest):
    if json.loads((root/'plan.json').read_text('utf8')) != manifest:
        raise ValueError('Training data, evaluation rows, base model or comparison options changed')
    path = root/'comparison.json'
    results = json.loads(path.read_text('utf8')) if path.exists() else []
    if [r['model'] for r in results] != list(manifest['jobs'])[:len(results)]:
        raise ValueError('Completed trials do not match the comparison order')
    for result in results:
        if file_digest(root/result['model']/'epoch-001.bin') != result['sha256']:
            raise ValueError('Changed model in completed comparison')
    return results


def compare(root, segments, fine_tune=False, *, only=None, reuse_base=None, plan=False, resume=False,
            cache_frozen_qkv=False, compare_qkv=False):
    jobs = dict(trials(fine_tune))
    if only is not None:
        if only not in jobs:
            raise ValueError('Choose --only from: ' + ', '.join(jobs))
        jobs = {only: jobs[only]}
    if cache_frozen_qkv or compare_qkv:
        if cache_frozen_qkv and compare_qkv:
            raise ValueError('Choose only one of --cache-frozen-qkv and --compare-qkv')
        frozen = {name: opts for name, opts in jobs.items() if opts.get('last_block_only')}
        if not frozen:
            raise ValueError('QKV caching requires at least one last-block trial with --fine-tune')
        if compare_qkv:
            # Use the same split, initial weights and batch plan for both variants.
            jobs = {}
            for name, opts in frozen.items():
                jobs[name] = opts
                jobs[name+'-qkv'] = dict(opts, cache_frozen_qkv=True)
        else:
            for opts in frozen.values():
                opts['cache_frozen_qkv'] = True
    if reuse_base is not None and not fine_tune:
        raise ValueError('--reuse-base requires --fine-tune')
    if resume and root is None:
        raise ValueError('Use --out to identify the comparison to resume')
    if not plan and not resume and root.exists():
        raise FileExistsError(f'Choose a new output directory: {root}')
    inputs, validation = split(segments)
    data = epochs.PreparedData(*inputs)
    segments = len(inputs[1])-1
    del inputs
    model, base_sha = verified_base(reuse_base, data) if reuse_base is not None else (None, None)
    if fine_tune and model is None:
        jobs = {'base': BASE, **jobs}
    manifest = dict(version=1, dataset=data.digest, alphabet=data.alphabet, seed=train.SEED, default_lr=epochs.LR,
                    context=tf.T, numpy=np.__version__, validation=hashlib.sha256(validation).hexdigest(),
                    base_sha256=base_sha, jobs=jobs)
    results = completed_trials(root, manifest) if resume else []
    if results and 'base' in jobs:
        model = root/'base'/'epoch-001.bin'
        base_sha = results[0]['sha256']
    pending = list(jobs.items())[len(results):]
    if plan:
        steps, remaining = {}, 0
        for name, opts in pending:
            order, offsets, lengths = data.first_plan(opts['batch_size'], opts['bucket'])
            cursor = 0
            # progress.json is written after latest.pt, so a crash can make
            # this estimate conservative. Actual resume uses latest.pt only.
            if resume and (root/name/'latest.pt').exists() and (root/name/'progress.json').exists():
                cursor = json.loads((root/name/'progress.json').read_text('utf8'))['global_step']
                if not 0 <= cursor <= len(lengths):
                    raise ValueError('Invalid progress cursor')
            steps[name] = len(lengths) - cursor
            remaining += int(data.counts[order[offsets[cursor]:]].sum())
        report = dict(segments=segments, targets_per_epoch=data.targets,
                      reuse_base=str(model) if model else None, steps=steps,
                      completed=[r['model'] for r in results], total_steps=sum(steps.values()),
                      total_targets=remaining, estimated_training_seconds=epochs.estimate_seconds(steps))
        if cache_frozen_qkv or compare_qkv:
            report['qkv_cache_bytes'] = epochs.qkv_cache_bytes(data.alphabet, BASE['width'])
        print(json.dumps(report, indent=2))
        return report

    if not pending:
        print('All comparisons already completed.')
        return results
    torch = epochs.cuda_train.require_cuda()
    if not resume:
        root.mkdir(parents=True, exist_ok=False)
        epochs.write_json(root/'plan.json', manifest)
    for name, options in pending:
        path = root / name
        checkpoint = resume and (path/'latest.pt').exists()
        restart = resume and not checkpoint and path.exists()
        # Collect cycles holding tensors from prior trials before measuring the
        # current peak. Resetting CUDA statistics alone leaves those live.
        gc.collect()
        weights, history, seconds = epochs.run_prepared(
            data, path, 1, resume=checkpoint, init_from=None if checkpoint else model,
            restart_uncheckpointed=restart, expected_source=base_sha,
            **options)
        # A crash can leave a final checkpoint but no validation record.
        # Verify the export before recording a score or using it as a base.
        steps = len(data.first_plan(options['batch_size'], options['bucket'])[2])
        check_first_epoch(history, steps, file_digest(path/'epoch-001.bin'))
        if name == 'base':
            model = path/'epoch-001.bin'
            base_sha = history[0]['sha256']
        pos = torch.as_tensor(tf.positions(options['width']), device=weights[0].device)
        pad = len(data.alphabet)
        metrics = epochs.evaluate(torch, weights, pos, validation, pad)
        result = dict(model=path.name, segments=segments, targets=data.targets, sha256=history[0]['sha256'],
                      steps=history[0]['step'], seconds=seconds,
                      validation=metrics, context=context_check(torch, weights, pos, validation, pad))
        if 'training' in history[0]:
            result['training'] = history[0]['training']
        results.append(result)
        print(json.dumps(result), flush=True)
        epochs.write_json(root/'comparison.json', results)
        del weights, pos
    return results


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, help='New output directory (required for training)')
    parser.add_argument('--segments', type=int, default=4000)
    parser.add_argument('--fine-tune', action='store_true', help='Compare updates from a common trained model')
    parser.add_argument('--only', help='Run just one named condition, e.g. all-b8-fast')
    parser.add_argument('--reuse-base', type=Path, help='Use a verified base/ directory from an earlier comparison')
    parser.add_argument('--plan', action='store_true', help='Check the inputs and list updates without CUDA or training')
    parser.add_argument('--resume', action='store_true', help='Continue a comparison with a saved plan.json')
    caching = parser.add_mutually_exclusive_group()
    caching.add_argument('--cache-frozen-qkv', action='store_true',
                         help='Precompute the first projection in last-block trials only')
    caching.add_argument('--compare-qkv', action='store_true',
                         help='Run each selected last-block trial with and without the QKV cache')
    args = parser.parse_args()
    if args.segments < 1:
        parser.error('--segments must be positive')
    if not args.plan and args.out is None:
        parser.error('--out is required for training')
    try:
        compare(args.out, args.segments, args.fine_tune, only=args.only, reuse_base=args.reuse_base,
                plan=args.plan, resume=args.resume, cache_frozen_qkv=args.cache_frozen_qkv,
                compare_qkv=args.compare_qkv)
    except (OSError, ValueError) as error:
        parser.error(str(error))
