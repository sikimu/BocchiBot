"""Build or reuse the NDL uint8 dataset. Training is opt-in."""
import sys
import hashlib
import json
from pathlib import Path
from tempfile import NamedTemporaryFile
from time import perf_counter
import zipfile

if __name__ == '__main__':
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from training_cli import options
    args = options(ndl=True)

import train
import numpy as np

BASE = train.ROOT / 'raw' / 'ndl-bocchi'
SOURCE = BASE / 'BocchiBot-NDL-kana.zip'
DATASET = BASE / 'BocchiBot-NDL-tokens.npz'
COMPRESSED = BASE / 'BocchiBot-NDL-tokens-compressed.npz'


def source_digest(source):
    with source.open('rb') as f:
        digest = hashlib.file_digest(f, 'sha256').hexdigest()
    if digest != source.with_suffix('.zip.sha256').read_text(encoding='ascii').split()[0]:
        raise ValueError(f'Checksum mismatch: {source}')
    return digest


def encode_docs(docs, alphabet):
    # The allowed kana and punctuation each occupy one UTF-16 code unit.
    if not 0 < len(alphabet) <= 255 or alphabet != ''.join(sorted(set(alphabet))):
        raise ValueError('Expected a sorted, unique alphabet with room for padding')
    lookup = np.full(65536, 255, dtype=np.uint8)
    lookup[list(map(ord, alphabet))] = np.arange(len(alphabet))
    bounds = np.cumsum([0] + [len(s) for s in docs], dtype=np.int64)
    tokens = np.empty(bounds[-1], dtype=np.uint8)
    for text, start, end in zip(docs, bounds[:-1], bounds[1:], strict=True):
        tokens[start:end] = lookup[np.frombuffer(text.encode('utf-16le'), dtype='<u2')]
    if tokens.max() >= len(alphabet):
        raise ValueError('Text contains characters outside the alphabet')
    return tokens, bounds


def load(path, digest, summary):
    with np.load(path, allow_pickle=False) as data:
        if data['source'].item() != digest:
            raise ValueError('The numeric dataset belongs to a different source ZIP')
        alphabet = data['alphabet'].item()
        tokens, bounds = data['tokens'], data['bounds']
    if (alphabet != summary['alphabet'] or len(alphabet) != summary['vocab']
            or tokens.dtype != np.uint8 or tokens.shape != (summary['chars'],)
            or tokens.max() >= len(alphabet)
            or bounds.dtype != np.int64 or bounds.shape != (summary['segments'] + 1,)
            or bounds[0] != 0 or bounds[-1] != len(tokens) or np.any(np.diff(bounds) < 2)):
        raise ValueError('Invalid token IDs, alphabet or segment boundaries')
    return tokens, bounds, alphabet


def build(source, path, digest, summary, compressed):
    with zipfile.ZipFile(source) as archive:
        docs = train.corpus(zipfile.Path(archive))
    alphabet = summary['alphabet']
    tokens, bounds = encode_docs(docs, alphabet)
    # Validate the actual file before replacing an existing dataset.
    with NamedTemporaryFile(dir=path.parent, suffix='.npz', delete=False) as f:
        tmp = Path(f.name)
    try:
        save = np.savez_compressed if compressed else np.savez
        save(tmp, tokens=tokens, bounds=bounds, alphabet=alphabet, source=digest)
        ids, offsets, chars = load(tmp, digest, summary)
        table = np.array(list(map(ord, chars)), dtype='<u2')
        for i, text in enumerate(docs):
            segment = ids[offsets[i]:offsets[i+1]]
            if table[segment].tobytes() != text.encode('utf-16le'):
                raise ValueError(f'Round-trip mismatch in segment {i+1}')
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)
    return ids, offsets, chars


def dataset(source=SOURCE, path=DATASET, *, compressed=False):
    digest = source_digest(source)
    # Avoid parsing the 59,729-entry ZIP directory on every training run.
    summary = json.loads(source.with_name('summary.json').read_text(encoding='utf-8'))
    if path.exists():
        try:
            return load(path, digest, summary)
        except (ValueError, KeyError, EOFError, zipfile.BadZipFile) as error:
            print('Rebuilding:', error, flush=True)
    print('Encoding and checking every segment...', flush=True)
    return build(source, path, digest, summary, compressed)


if __name__ == '__main__':
    start = perf_counter()
    path = COMPRESSED if args.compressed else DATASET
    tokens, bounds, alphabet = dataset(path=path, compressed=args.compressed)
    print(path, path.stat().st_size, 'bytes')
    print(len(tokens), 'tokens,', len(bounds)-1, 'segments,', len(alphabet),
          'characters,', round(perf_counter()-start, 3), 'seconds', flush=True)
    if args.train or args.benchmark:
        # Views share the uint8 buffer. Only the current batch is widened.
        docs = [tokens[i:j] for i,j in zip(bounds[:-1], bounds[1:])]
        output = None if args.benchmark else BASE / 'transformer.bin'
        train.train_model(docs, alphabet, output, args.steps, args.device)
