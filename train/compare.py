"""Compare training configurations on the same subset, holding out whole books."""
import argparse
import json
from pathlib import Path
import sys
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parent))
import epochs
import ndl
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
    sample = torch.as_tensor(full[ids], device='cuda', dtype=torch.long)
    with torch.no_grad():
        predictions = []
        for length in (256, 128):
            inputs = sample[:, -length-1:]
            scores = torch.cat([epochs.cuda_train.logits_for(weights, b.T, pos[-length:])[:, -8:]
                                for b in inputs.split(32)])
            predictions.append(scores.argmax(-1))
        all_text, suffix = predictions
        return dict(targets=all_text.numel(),
                    changed=(all_text != suffix).float().mean().item(),
                    full_accuracy=(all_text == sample[:, -8:]).float().mean().item(),
                    suffix_accuracy=(suffix == sample[:, -8:]).float().mean().item())


def compare(root, segments, fine_tune=False):
    torch = epochs.cuda_train.require_cuda()
    data, validation = split(segments)
    root.mkdir(parents=True, exist_ok=False)
    results = []
    def measure(name, **options):
        path = root / name
        epochs.run(*data, path, 1, **options)
        state = torch.load(path/'latest.pt', map_location='cpu', weights_only=True)
        weights = [w.cuda() for w in state['weights']]
        pos = torch.as_tensor(tf.positions(options['width']), device='cuda')
        metrics = epochs.evaluate(torch, weights, pos, validation, len(data[2]))
        progress = json.loads((path/'progress.json').read_text())
        result = dict(model=path.name, segments=segments, targets=progress['targets'],
                      steps=progress['batches'], seconds=progress['ms_per_step']*progress['batches']/1000,
                      validation=metrics, context=context_check(torch, weights, pos, validation, len(data[2])))
        results.append(result)
        print(json.dumps(result), flush=True)
        epochs.write_json(root/'comparison.json', results)
        return path/'epoch-001.bin'

    if fine_tune:
        # Train a common starting point *without* the held-out books.
        # The distributed v12 weights have already seen them.
        options = dict(layers=2, width=192, bucket=True)
        model = measure('base', **options, batch_size=4)
        for batch, fast, last_only in [(4, False, False), (8, True, False),
                                       (8, False, True), (8, True, True), (16, True, True)]:
            name = ('last' if last_only else 'all') + f'-b{batch}' + ('-fast' if fast else '')
            measure(name, **options, batch_size=batch, fast=fast, lr=.0003,
                    init_from=model, last_block_only=last_only)
        return
    for layers, width, batch, bucket in [
            (1, 256, 4, False), (1, 256, 4, True), (1, 256, 8, True),
            (2, 192, 4, True), (2, 192, 8, True), (2, 256, 4, True)]:
        measure(f'l{layers}-w{width}-b{batch}-bucket{int(bucket)}',
                layers=layers, width=width, batch_size=batch, bucket=bucket)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--segments', type=int, default=4000)
    parser.add_argument('--fine-tune', action='store_true', help='Compare updates from a common trained model')
    args = parser.parse_args()
    if args.segments < 1:
        parser.error('--segments must be positive')
    compare(args.out, args.segments, args.fine_tune)
