"""Run directly with Python. CUDA comparisons are skipped on CPU-only hosts."""
import json
from pathlib import Path
import struct
import shutil
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))
import train
import transformer as tf
import ndl
import epochs
import numpy as np

try:
    import torch
except ImportError:
    torch = None


class TrainingTest(unittest.TestCase):
    @unittest.skipUnless(torch is not None and torch.cuda.is_available(), 'CUDA unavailable')
    def test_graph_updates(self):
        # Compare real losses (including the first replay) after several
        # replays, interleaved with inputs using the ordinary update path.
        rows = torch.randint(0, 3, (40, 257), generator=torch.Generator().manual_seed(42))
        position = torch.as_tensor(tf.positions(192), device='cuda')
        params = tf.init(3, 42, layers=2, width=192)

        def train_batches(fast):
            weights = [torch.tensor(w, device='cuda', requires_grad=True) for w in params]
            optimizer = torch.optim.Adam(weights, lr=.001, fused=True, capturable=fast)
            step = epochs.cuda_train.training_step(weights, position, optimizer, graph_batch=4 if fast else None)
            batches = rows.to('cuda', dtype=torch.uint8 if fast else torch.long).split(4)
            losses = []
            for i, batch in enumerate(batches):
                if i == 5:
                    batch = batch[:, :65]
                if i == 8:
                    batch = batch[:1]
                losses.append(step(batch))
            for state in optimizer.state.values():
                self.assertEqual(state['step'].item(), len(batches))
            return torch.stack(losses), weights

        expected, reference = train_batches(False)
        losses, weights = train_batches(True)
        torch.testing.assert_close(losses, expected, atol=1e-5, rtol=1e-5)
        for a, b in zip(reference, weights, strict=True):
            torch.testing.assert_close(a, b, atol=1e-5, rtol=1e-4)

    @unittest.skipUnless(torch is not None and torch.cuda.is_available(), 'CUDA unavailable')
    def test_fine_tune_resume(self):
        ids, bounds = ndl.encode_docs(['あいう'*100]*40, 'あいう')
        options = dict(layers=2, width=192, bucket=True, fast=True, last_block_only=True, lr=.0003)
        with tempfile.TemporaryDirectory() as tmp:
            model, output = Path(tmp)/'start.bin', Path(tmp)/'run'
            initial = tf.init(3, 7, layers=2, width=192)
            model.write_bytes(train.model_bytes(initial, 'あいう'))
            epochs.run(ids, bounds, 'あいう', output, 1, init_from=model, stop_step=6, **options)
            model.unlink()  # latest.pt must be sufficient to continue
            with self.assertRaises(ValueError):
                epochs.run(ids, bounds, 'あいう', output, 1, resume=True, **{**options, 'last_block_only': False})
            epochs.run(ids, bounds, 'あいう', output, 1, resume=True, **options)
            state = torch.load(output/'latest.pt', map_location='cpu', weights_only=True)
            self.assertEqual(len(state['adam']['state']), 5)
            for s in state['adam']['state'].values():
                self.assertEqual(s['step'].item(), state['config']['steps'])
            for i, (w, x) in enumerate(zip(state['weights'], initial, strict=True)):
                self.assertEqual(np.array_equal(w.numpy(), x), i < 5)

    def test_batch_plan(self):
        counts = np.tile(np.arange(1, 257), 5)
        for bucket in (False, True):
            order, offsets, lengths = epochs.batch_plan(counts, 2, 4, bucket)
            np.testing.assert_array_equal(np.sort(order), np.arange(len(counts)))
            self.assertEqual(offsets[0], 0)
            self.assertEqual(offsets[-1], len(counts))
            self.assertTrue(np.all(np.diff(offsets)>0))
            self.assertTrue(np.all(np.diff(offsets)*lengths <= 4*tf.T))
            self.assertTrue(np.all(np.maximum.reduceat(counts[order], offsets[:-1]) <= lengths))
            if not bucket:
                np.testing.assert_array_equal(order, epochs.order_for(len(counts), 2))
            for a, b in zip((order, offsets, lengths), epochs.batch_plan(counts, 2, 4, bucket)):
                np.testing.assert_array_equal(a, b)

    @unittest.skipUnless(torch is not None and shutil.which('node'), 'Requires PyTorch and Node')
    def test_browser_predictions(self):
        # Compare every output logit after appending, replacing a prefix,
        # shortening and advancing the sliding window.
        js = """
        const fs=require('fs'),document={};
        const read=eval(fs.readFileSync('transformer.js','utf8')+'\\n'+
                        fs.readFileSync('story.js','utf8')+'\\nreadModel');
        const {predict,append}=read(Uint8Array.from(fs.readFileSync(process.argv[1])).buffer);
        const ids=Array.from({length:256},(_,i)=>i%3);
        const inputs=[ids.slice(0,4),ids.slice(0,5),[1,0,2],[1],ids.slice()];
        append(ids,1);
        inputs.push(ids);
        console.log(JSON.stringify(inputs.map(x=>[x,Array.from(predict(x))])));
        """
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)/'model.bin'
            for layers, width in [(1,256),(2,192),(2,256)]:
                params = tf.init(3, 42, layers=layers, width=width)
                path.write_bytes(train.model_bytes(params, 'あいう'))
                predictions = json.loads(subprocess.check_output(
                    ['node', '-e', js, str(path)], cwd=train.ROOT))
                self.assertEqual(len(predictions[-1][0]), 193 if layers==2 else 256)
                for ids, logits in predictions:
                    batch = torch.tensor(ids+[0])[:,None]
                    expected = epochs.cuda_train.logits_for(
                        list(map(torch.from_numpy, params)), batch, torch.from_numpy(tf.positions(width)))
                    np.testing.assert_allclose(logits, expected[0,-1].numpy(), atol=1e-5)

    @unittest.skipUnless(torch is not None and torch.cuda.is_available(), 'CUDA unavailable')
    def test_bucket_resume(self):
        ids, bounds = ndl.encode_docs(['あいう'*n for n in range(1, 100)], 'あいう')
        options = dict(layers=2, width=192, bucket=True)
        with tempfile.TemporaryDirectory() as tmp:
            full, resumed = Path(tmp)/'full', Path(tmp)/'resumed'
            epochs.run(ids, bounds, 'あいう', full, 2, **options)
            epochs.run(ids, bounds, 'あいう', resumed, 2, stop_step=3, **options)
            with self.assertRaises(ValueError):
                epochs.run(ids, bounds, 'あいう', resumed, 2, resume=True)
            epochs.run(ids, bounds, 'あいう', resumed, 2, resume=True, **options)
            # CUDA reductions may differ by a few float32 rounding errors.
            a, b = [torch.load(path/'latest.pt', map_location='cpu', weights_only=True)
                    for path in (full, resumed)]
            self.assertEqual((a['epoch'],a['cursor']), (3,0))
            for key in ('config','epoch','cursor','seen'):
                self.assertEqual(a[key], b[key])
            for x, y in zip(a['history'], b['history'], strict=True):
                for key in ('step','sample_targets','sample_accuracy'):
                    self.assertEqual(x[key], y[key])
                for key in ('train_loss','sample_loss'):
                    self.assertAlmostEqual(x[key], y[key], delta=1e-6)
            for x, y in zip(a['weights'], b['weights'], strict=True):
                torch.testing.assert_close(x, y, rtol=1e-5, atol=1e-6)
            for i, state in a['adam']['state'].items():
                self.assertEqual(state['step'].item(), b['adam']['state'][i]['step'].item())

    def test_epoch_coverage(self):
        docs = ['あい', 'いうあ' * 85 + 'あい', 'うあい' * 86, 'あいう' * 200]
        ids, bounds = ndl.encode_docs(docs, 'あいう')
        rows, counts = epochs.chunks(ids, bounds, 3)
        np.testing.assert_array_equal(counts, [1, 256, 256, 1, 256, 256, 87])
        pairs = [(x, y) for row in rows for x, y in zip(row, row[1:]) if y != 3]
        expected = []
        for start, end in zip(bounds, bounds[1:]):
            segment = ids[start:end]
            expected.extend(zip(segment, segment[1:]))
        self.assertEqual(pairs, expected)
        order = epochs.order_for(len(rows), 2)
        np.testing.assert_array_equal(np.sort(order), np.arange(len(rows)))
        np.testing.assert_array_equal(order, epochs.order_for(len(rows), 2))

    @unittest.skipUnless(torch is not None and torch.cuda.is_available(), 'CUDA unavailable')
    def test_resume_and_extend(self):
        ids, bounds = ndl.encode_docs(['あいう' * 780, 'あい'], 'あいう')
        with tempfile.TemporaryDirectory() as tmp:
            full, resumed = Path(tmp) / 'full', Path(tmp) / 'resumed'
            epochs.run(ids, bounds, 'あいう', full, 2)
            epochs.run(ids, bounds, 'あいう', resumed, 1, stop_step=2)
            epochs.run(ids, bounds, 'あいう', resumed, 1, resume=True)
            epochs.run(ids, bounds, 'あいう', resumed, 2, resume=True)
            for filename in ('epoch-001.bin', 'epoch-002.bin'):
                self.assertEqual((full / filename).read_bytes(), (resumed / filename).read_bytes())

    def test_segments(self):
        ids, bounds = ndl.encode_docs(['あい', 'う' * 258], 'あいう')
        self.assertEqual(ids.dtype, np.uint8)
        np.testing.assert_array_equal(bounds, [0, 2, 260])
        docs = [ids[i:j] for i, j in zip(bounds[:-1], bounds[1:])]
        batch = next(train.batches(docs, 3, 1))
        self.assertEqual(batch.shape, (257, 4))
        self.assertTrue((batch[0] == 0).any())
        for column in batch.T:
            if column[0] == 0:
                np.testing.assert_array_equal(column[:2], [0, 1])
                self.assertTrue((column[2:] == 3).all())
            else:
                self.assertTrue((column == 2).all())

    def test_adam(self):
        # Original update order, including repeated IDs and a short document.
        docs = [np.array([1, 0, 1, 2], dtype=np.uint8)]
        expected = tf.init(3, 42)
        m, v = [list(map(np.zeros_like, expected)) for _ in range(2)]
        for step, batch in enumerate(train.batches(docs, 3, 2), 1):
            active = batch[1:] < 3
            _, grads = tf.gradient(expected, batch[:-1], batch[1:][active], active)
            for j, g in enumerate(grads):
                m[j] = .9*m[j] + .1*g
                v[j] = .999*v[j] + .001*g*g
                expected[j] -= .001*(m[j]/(1-.9**step))/(np.sqrt(v[j]/(1-.999**step))+1e-8)
        actual = tf.init(3, 42)
        train.fit(actual, 2, .001, docs, 3)
        for x, y in zip(expected, actual):
            np.testing.assert_array_equal(x, y)

    def test_export(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'model.bin'
            train.train_model([np.array([0, 1, 2])], 'あいう', path, 1)
            data = path.read_bytes()
            self.assertEqual(data[:4], b'TRF2')
            end = 8 + struct.unpack_from('<I', data, 4)[0]
            self.assertEqual(json.loads(data[8:end]), dict(chars='あいう', h=tf.D, context=tf.T))
            weights = np.frombuffer(data[end:], dtype='<f4')
            self.assertTrue(np.isfinite(weights).all())
            self.assertEqual(weights.size, sum(w.size for w in tf.init(3, 42)))

    def test_load_model(self):
        import hashlib
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)/'model.bin'
            for layers, width in [(1, 256), (2, 192)]:
                expected = tf.init(3, 123, layers=layers, width=width)
                data = train.model_bytes(expected, 'あいう')
                path.write_bytes(data)
                actual, digest = train.load_model(path, 'あいう', layers=layers, width=width)
                self.assertEqual(digest, hashlib.sha256(data).hexdigest())
                for a, b in zip(actual, expected, strict=True):
                    self.assertEqual(a.dtype, np.float32)
                    np.testing.assert_array_equal(a, b)
                self.assertEqual(train.model_bytes(actual, 'あいう'), data)

    def test_invalid_model(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)/'model.bin'
            data = train.model_bytes(tf.init(3, 42, layers=2, width=192), 'あいう')
            path.write_bytes(data)
            for chars, layers, width in [('いうあ', 2, 192), ('あいう', 1, 192), ('あいう', 2, 256)]:
                with self.assertRaises(ValueError):
                    train.load_model(path, chars, layers=layers, width=width)
            for invalid in (b'TRF2', b'TRF1'+data[4:], data[:10], data[:8]+b'!'+data[9:], data[:-4],
                            data+b'x', data.replace(b'"context": 256', b'"context": 128', 1),
                            data[:-4]+struct.pack('<f', float('nan'))):
                path.write_bytes(invalid)
                with self.assertRaises(ValueError):
                    train.load_model(path, 'あいう', layers=2, width=192)

    @unittest.skipUnless(torch is not None and torch.cuda.is_available(), 'CUDA unavailable')
    def test_cuda(self):
        import cuda_train
        rng = np.random.default_rng(42)
        params = tf.init(84, 42)
        pos = torch.as_tensor(tf.pos, device='cuda')
        for padded in (False, True):
            batch = rng.integers(0, 84, size=(tf.T+1, 4), dtype=np.int64)
            if padded:
                batch[2:, 0] = 84
                batch[80:, 2] = 84
            active = batch[1:] < 84
            loss, grads = tf.gradient(params, batch[:-1], batch[1:][active], active)
            weights = [torch.tensor(x, device='cuda', requires_grad=True) for x in params]
            gpu_loss = cuda_train.objective(weights, torch.as_tensor(batch, device='cuda'), pos)
            gpu_loss.backward()
            self.assertAlmostEqual(gpu_loss.item(), float(loss), delta=1e-5)
            for w, g in zip(weights, grads):
                np.testing.assert_allclose(w.grad.cpu().numpy(), g, atol=1e-6, rtol=1e-4)


if __name__ == '__main__':
    unittest.main()
