"""Run directly with Python. CUDA comparisons are skipped on CPU-only hosts."""
import hashlib
import json
import os
from pathlib import Path
import struct
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import train
import transformer as tf
import ndl
import epochs
import compare
import numpy as np

# Configure cuBLAS before CUDA initialization for the deterministic resume test.
os.environ.setdefault('CUBLAS_WORKSPACE_CONFIG', ':4096:8')
try:
    import torch
except ImportError:
    torch = None


class TrainingTest(unittest.TestCase):
    def test_epoch_plan(self):
        ids, bounds = ndl.encode_docs(['あいう'*256]*8, 'あいう')
        data = epochs.PreparedData(ids, bounds, 'あいう')
        recipe = dict(layers=2, width=192, batch_size=8, bucket=True, fast=True)
        with tempfile.TemporaryDirectory() as tmp, patch.object(
                epochs.cuda_train, 'require_cuda', side_effect=AssertionError('Unexpected GPU access')):
            root = Path(tmp)
            model = root/'initial.bin'
            blob = train.model_bytes(tf.init(3, 42, layers=2, width=192), 'あいう')
            model.write_bytes(blob)
            options = dict(recipe, plan_only=True)
            plan = epochs.run_prepared(data, None, 2, init_from=model, **options)
            self.assertEqual(plan['remaining_steps'], 6)
            self.assertEqual(plan['targets_per_epoch'], 8*767)
            self.assertEqual(plan['padding_per_epoch'], 8)
            self.assertEqual(plan['qkv_cache_bytes'], 0)
            self.assertEqual(list(root.iterdir()), [model])
            with self.assertRaisesRegex(ValueError, 'last-block-only'):
                epochs.run_prepared(data, None, 1, cache_frozen_qkv=True, **options)
            for last in (True, False):
                config = dict(data.config(**recipe), init_sha256=hashlib.sha256(blob).hexdigest(),
                              last_block_only=last, torch='previous')
                if last:
                    config.update(version=4, cache_frozen_qkv=True)
                epochs.write_json(root/'config.json', config)
                (root/'latest.pt').touch()  # Preview must not deserialize it.
                epochs.write_json(root/'progress.json', dict(global_step=4))
                resumed = epochs.run_prepared(data, root, 2, resume=True, last_block_only=last,
                                              cache_frozen_qkv=last, **options)
                self.assertEqual(resumed['remaining_steps'], 2)
                self.assertEqual(resumed['qkv_cache_bytes'] > 0, last)
                with self.assertRaisesRegex(ValueError, 'configuration changed'):
                    epochs.run_prepared(data, root, 2, resume=True, last_block_only=not last, **options)

    def test_comparison_plan(self):
        alphabet = 'あいう'
        ids, bounds = ndl.encode_docs(['あいう'*175, 'いう'*64, 'うあ'], alphabet)
        data = epochs.PreparedData(ids, bounds, alphabet)
        self.assertIs(data.first_plan(4, True), data.first_plan(4, True))
        with tempfile.TemporaryDirectory() as tmp, patch.object(
                compare, 'split', return_value=((ids, bounds, alphabet), data.rows)), patch.object(
                epochs.cuda_train, 'require_cuda', side_effect=AssertionError('Unexpected GPU access')):
            base, out = Path(tmp)/'base', Path(tmp)/'out'
            base.mkdir()
            config = dict(data.config(**compare.BASE), torch='previous')
            epochs.write_json(base/'config.json', config)
            binary = train.model_bytes(tf.init(3, 42, layers=2, width=192), alphabet)
            (base/'epoch-001.bin').write_bytes(binary)
            epochs.write_json(base/'metrics.json', [dict(epoch=1, step=config['steps'],
                                                       sha256=hashlib.sha256(binary).hexdigest())])
            full = compare.compare(out, 3, True, plan=True)
            self.assertEqual(len(full['steps']), 6)
            self.assertEqual(epochs.estimate_seconds({'all-b8-fast': 24186}), 298.)
            self.assertIsNone(epochs.estimate_seconds({'unmeasured': 100}))
            one = compare.compare(out, 3, True, only='all-b8-fast', reuse_base=base, plan=True)
            self.assertEqual(one['steps'], {'all-b8-fast': full['steps']['all-b8-fast']})
            self.assertEqual(full['total_targets'], 6*one['total_targets'])
            cached = compare.compare(out, 3, True, only='last-b16-fast', reuse_base=base,
                                     cache_frozen_qkv=True, plan=True)
            self.assertEqual(cached['qkv_cache_bytes'], 4*tf.T*3*192*4)
            paired = compare.compare(out, 3, True, only='last-b16-fast', reuse_base=base,
                                     compare_qkv=True, plan=True)
            self.assertEqual(list(paired['steps']), ['last-b16-fast', 'last-b16-fast-qkv'])
            self.assertEqual(paired['total_steps'], 2*cached['total_steps'])
            self.assertEqual(paired['total_targets'], 2*cached['total_targets'])
            self.assertIsNotNone(paired['estimated_training_seconds'])
            with self.assertRaisesRegex(ValueError, 'Choose only one'):
                compare.compare(out, 3, True, cache_frozen_qkv=True, compare_qkv=True, plan=True)
            with self.assertRaisesRegex(ValueError, 'last-block'):
                compare.compare(out, 3, True, only='all-b8-fast', cache_frozen_qkv=True, plan=True)
            self.assertFalse(out.exists())
            with self.assertRaisesRegex(ValueError, 'split'):
                compare.verified_base(base, epochs.PreparedData(ids[::-1].copy(), bounds, alphabet))
            (base/'epoch-001.bin').write_bytes(binary[:-4]+bytes(4))
            with self.assertRaisesRegex(ValueError, 'completed'):
                compare.compare(out, 3, True, reuse_base=base, plan=True)

    def test_restart_guards(self):
        config = dict(alphabet='あいう', width=192, layers=2, steps=epochs.FIRST_SAVE)
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)
            (path/'config.json.tmp').write_bytes(b'{')
            epochs.check_restart(path, config)
            epochs.write_json(path/'config.json', config)
            with self.assertRaisesRegex(ValueError, 'changed configuration'):
                epochs.check_restart(path, dict(config, steps=config['steps']-1))
            (path/'epoch-001.bin.tmp').write_bytes(b'TRF')
            epochs.check_restart(path, config)
            export = train.model_bytes(tf.init(3, 42, layers=2, width=192), 'あいう')
            epochs.save(path/'epoch-001.bin', export)
            epochs.check_restart(path, config)
            (path/'metrics.json.tmp').write_bytes(b'[')
            epochs.check_restart(path, config)
            record = dict(epoch=1, step=config['steps'], sha256=hashlib.sha256(export).hexdigest())
            epochs.write_json(path/'metrics.json', [record])
            (path/'latest.tmp').write_bytes(b'partial')
            epochs.check_restart(path, config)
            epochs.write_json(path/'metrics.json', [dict(record, sha256='wrong')])
            with self.assertRaisesRegex(ValueError, 'saved metrics'):
                epochs.check_restart(path, config)
            epochs.write_json(path/'metrics.json', [record])
            longer = dict(config, steps=epochs.FIRST_SAVE+1)
            epochs.write_json(path/'config.json', longer)
            with self.assertRaisesRegex(ValueError, 'Unexpected files'):
                epochs.check_restart(path, longer)
            epochs.write_json(path/'config.json', config)
            (path/'unrelated').touch()
            with self.assertRaisesRegex(ValueError, 'Unexpected files'):
                epochs.check_restart(path, config)

    @unittest.skipUnless(torch is not None and torch.cuda.is_available(), 'CUDA unavailable')
    def test_first_save_interruptions(self):
        inputs = *ndl.encode_docs(['あいう'*100]*4, 'あいう'), 'あいう'
        validation = epochs.PreparedData(*inputs).rows
        save = epochs.save

        def interrupt(path, blob):
            save(path, blob)
            if path.name == interrupted:
                raise InterruptedError

        with tempfile.TemporaryDirectory() as tmp, patch.object(compare, 'split', return_value=(inputs, validation)):
            out = Path(tmp)/'run'
            options = dict(only='l1-w256-b4-bucket0')
            for interrupted in ('config.json', 'epoch-001.bin', 'metrics.json'):
                with patch.object(epochs, 'save', side_effect=interrupt), self.assertRaises(InterruptedError):
                    compare.compare(out, 4, **options)
                options['resume'] = True
            with patch.object(torch, 'save', side_effect=InterruptedError), self.assertRaises(InterruptedError):
                compare.compare(out, 4, **options)
            result, = compare.compare(out, 4, **options)
            self.assertEqual(result['steps'], 2)
            self.assertGreater(result['training']['peak_allocated_bytes'], 0)
            self.assertAlmostEqual(result['training']['seconds'] * result['training']['targets_per_second'],
                                   result['targets'])

    @unittest.skipUnless(torch is not None, 'Requires PyTorch')
    def test_comparison_resume(self):
        # Simulate a crash, without loading a real checkpoint or updating weights.
        ids, bounds = ndl.encode_docs(['あいう'*256]*8, 'あいう')
        inputs = ids, bounds, 'あいう'
        validation = epochs.PreparedData(*inputs).rows
        name = 'all-b8-fast'
        calls = []

        def simulate(data, path, epochs_wanted, **options):
            calls.append(path.name)
            path.mkdir(exist_ok=True)
            _, _, lengths = data.first_plan(options['batch_size'], options['bucket'])
            if path.name == name:
                self.assertEqual(options['expected_source'], hashlib.sha256(b'base').hexdigest())
                if not options['resume']:
                    self.assertEqual(options['init_from'], path.parent/'base'/'epoch-001.bin')
                    (path/'latest.pt').touch()
                    epochs.write_json(path/'progress.json', dict(global_step=1))
                    raise InterruptedError
                self.assertIsNone(options['init_from'])
            model = path.name.encode()
            (path/'epoch-001.bin').write_bytes(model)
            history = [dict(sha256=hashlib.sha256(model).hexdigest(), epoch=1, step=len(lengths))]
            return [torch.zeros(1)], history, 1.

        with (tempfile.TemporaryDirectory() as tmp,
              patch.object(compare, 'split', return_value=(inputs, validation)),
              patch.object(epochs.cuda_train, 'require_cuda', return_value=torch) as backend,
              patch.object(epochs, 'run_prepared', side_effect=simulate),
              patch.object(epochs, 'evaluate', return_value={}),
              patch.object(compare, 'context_check', return_value={})):
            path = Path(tmp)/'out'
            options = dict(fine_tune=True, only=name)
            with self.assertRaises(InterruptedError):
                compare.compare(path, 8, **options)
            options['resume'] = True
            plan = compare.compare(path, 8, plan=True, **options)
            order, offsets, lengths = epochs.batch_plan(epochs.PreparedData(*inputs).counts, 1, 8, True)
            self.assertEqual(plan['completed'], ['base'])
            self.assertEqual(plan['steps'], {name: len(lengths)-1})
            self.assertEqual(plan['total_targets'], int((validation[order[offsets[1]:], 1:] != 3).sum()))
            backend.assert_called_once()
            results = compare.compare(path, 8, **options)
            self.assertEqual(calls, ['base', name, name])
            backend.side_effect = AssertionError('Unexpected GPU access')
            self.assertEqual(compare.compare(path, 8, **options), results)
            with self.assertRaisesRegex(ValueError, 'options changed'):
                compare.compare(path, 8, fine_tune=True, resume=True)
            validation[0, 0] ^= 1
            with self.assertRaisesRegex(ValueError, 'evaluation rows'):
                compare.compare(path, 8, **options)
            validation[0, 0] ^= 1
            (path/name/'epoch-001.bin').write_bytes(b'broken')
            with self.assertRaisesRegex(ValueError, 'Changed model'):
                compare.compare(path, 8, **options)

    @unittest.skipUnless(torch is not None, 'Requires PyTorch')
    def test_frozen_projection(self):
        weights = [torch.from_numpy(w) for w in tf.init(3, 42, layers=2, width=16)]
        pos = torch.from_numpy(tf.positions(16))
        cache = epochs.cuda_train.frozen_qkv_cache(weights, pos)
        self.assertEqual(cache[0].shape, (4*tf.T, 3*16))
        for length in (32, 96, tf.T):
            batch = torch.randint(0, 3, (length+1, 4), generator=torch.Generator().manual_seed(42))
            batch[5:, 0] = 3
            expected = epochs.cuda_train.logits_for(weights, batch, pos)
            actual = epochs.cuda_train.logits_for(weights, batch, pos, qkv_cache=cache)
            torch.testing.assert_close(actual, expected)
        weights[0].requires_grad_(True)
        with self.assertRaisesRegex(ValueError, 'trainable'):
            epochs.cuda_train.frozen_qkv_cache(weights, pos)

    @unittest.skipUnless(torch is not None, 'Requires PyTorch')
    def test_context_tail(self):
        rows = np.random.default_rng(42).integers(0, 3, (35, tf.T+1), dtype=np.uint8)
        pos = torch.from_numpy(tf.positions(16))
        for layers in (1, 2):
            weights = [torch.from_numpy(w) for w in tf.init(3, 42, layers=layers, width=16)]
            predictions = []
            for length in (tf.T, tf.T//2):
                batch = torch.as_tensor(rows[:, -length-1:], dtype=torch.long).T
                args = weights, batch, pos[-length:]
                expected = epochs.cuda_train.logits_for(*args)[:, -8:]
                tail = epochs.cuda_train.logits_for(*args, tail=8)
                torch.testing.assert_close(tail, expected)
                predictions.append(expected.argmax(-1))
            full, suffix = predictions
            labels = torch.as_tensor(rows[:, -8:])
            self.assertEqual(compare.context_check(torch, weights, pos, rows, 3),
                             dict(targets=full.numel(), changed=(full != suffix).float().mean().item(),
                                  full_accuracy=(full == labels).float().mean().item(),
                                  suffix_accuracy=(suffix == labels).float().mean().item()))

    def test_bucket_order_compatibility(self):
        # Reproduce the original list shuffle used by existing checkpoints.
        counts = np.tile(np.arange(1, 257), 5)
        for epoch, batch_size in [(1, 4), (7, 8), (12, 16)]:
            order = epochs.order_for(len(counts), epoch)
            bins = (counts[order]-1)//32
            batches = []
            for group in np.unique(bins):
                length = 32*(group+1)
                size = batch_size*tf.T//length
                ids = order[bins == group]
                batches.extend((ids[i:i+size], length) for i in range(0, len(ids), size))
            np.random.default_rng([train.SEED, epoch, 1]).shuffle(batches)
            rows, lengths = zip(*batches)
            actual, offsets, padded = epochs.batch_plan(counts, epoch, batch_size, True)
            np.testing.assert_array_equal(actual, np.concatenate(rows))
            np.testing.assert_array_equal(offsets, np.cumsum([0]+list(map(len, rows))))
            np.testing.assert_array_equal(padded, lengths)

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
            reference = Path(tmp)/'uncached'
            epochs.run(ids, bounds, 'あいう', reference, 1, init_from=model, **options)
            options['cache_frozen_qkv'] = True
            epochs.run(ids, bounds, 'あいう', output, 1, init_from=model, stop_step=6, **options)
            model.unlink()  # latest.pt must be sufficient to continue
            with self.assertRaises(ValueError):
                epochs.run(ids, bounds, 'あいう', output, 1, resume=True, **{**options, 'last_block_only': False})
            with self.assertRaisesRegex(ValueError, 'configuration changed'):
                epochs.run(ids, bounds, 'あいう', output, 1, resume=True, **{**options, 'cache_frozen_qkv': False})
            epochs.run(ids, bounds, 'あいう', output, 1, resume=True, **options)
            state = torch.load(output/'latest.pt', map_location='cpu', weights_only=True)
            baseline = torch.load(reference/'latest.pt', map_location='cpu', weights_only=True)
            for key in ('train_loss', 'sample_loss'):
                self.assertAlmostEqual(state['history'][0][key], baseline['history'][0][key], delta=1e-5)
            for a, b in zip(state['weights'], baseline['weights'], strict=True):
                torch.testing.assert_close(a, b, rtol=1e-4, atol=1e-5)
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

    @unittest.skipUnless(torch is not None, 'Requires PyTorch')
    def test_evaluate_cpu(self):
        # Compare with the original per-batch scalar reads, including a
        # partial batch and a dataset larger than the fixed sample.
        weights = [torch.from_numpy(w) for w in tf.init(3, 42, layers=2, width=8)]
        pos = torch.from_numpy(tf.positions(8))
        rows = np.random.default_rng(42).integers(0, 3, (1031, 9), dtype=np.uint8)
        rows[::3, 4:] = 3
        for data in (rows[:19], rows):
            sample = np.random.default_rng(101).choice(len(data), min(len(data), 1024), replace=False)
            correct = total = 0
            loss_sum = 0.
            for start in range(0, len(sample), 16):
                batch = torch.as_tensor(data[sample[start:start+16]], dtype=torch.long)
                logits = epochs.cuda_train.logits_for(weights, batch.T, pos)
                labels = batch[:, 1:]
                active = labels != 3
                correct += ((logits.argmax(-1) == labels) & active).sum().item()
                total += active.sum().item()
                loss_sum += torch.nn.functional.cross_entropy(
                    logits.flatten(0, 1), labels.reshape(-1), ignore_index=3, reduction='sum'
                ).item()
            actual = epochs.evaluate(torch, weights, pos, data, 3)
            self.assertEqual(actual, dict(sample_loss=loss_sum/total, sample_accuracy=correct/total,
                                          sample_targets=total))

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
        # Isolate checkpoint restoration from variation in CUDA reduction order.
        self.addCleanup(torch.use_deterministic_algorithms, torch.are_deterministic_algorithms_enabled(),
                        warn_only=torch.is_deterministic_algorithms_warn_only_enabled())
        torch.use_deterministic_algorithms(True)
        ids, bounds = ndl.encode_docs(['あいう'*n for n in range(1, 100)], 'あいう')
        options = dict(layers=2, width=192, bucket=True)
        with tempfile.TemporaryDirectory() as tmp:
            full, resumed = Path(tmp)/'full', Path(tmp)/'resumed'
            epochs.run(ids, bounds, 'あいう', full, 2, **options)
            epochs.run(ids, bounds, 'あいう', resumed, 2, stop_step=3, **options)
            with self.assertRaises(ValueError):
                epochs.run(ids, bounds, 'あいう', resumed, 2, resume=True)
            epochs.run(ids, bounds, 'あいう', resumed, 2, resume=True, **options)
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

    def test_batch_sampling_order(self):
        # Enumerate legal windows directly, including short and exact-fit
        # segments. Draw four at a time across a block boundary and tail.
        docs = [(np.arange(n)+i*8).astype(np.uint8) % 84
                for i, n in enumerate((2, 255, 256, 257, 258, 271))]
        windows = [doc[j:j+tf.T+1] for doc in docs for j in range(max(1, len(doc)-tf.T))]
        for vocab in (84, np.uint8(84)):
            rng = np.random.default_rng(train.SEED)
            for _, batch in zip(range(259), train.batches(docs, vocab, 259), strict=True):
                expected = np.full((tf.T+1, 4), vocab)
                for col, index in enumerate(rng.integers(len(windows), size=4)):
                    chunk = windows[index]
                    expected[:len(chunk), col] = chunk
                np.testing.assert_array_equal(batch, expected, strict=True)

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
