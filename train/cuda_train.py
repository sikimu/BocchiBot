"""Optional PyTorch CUDA backend for the same float32 TRF2 model."""
from functools import cache

import numpy as np
import transformer as tf


def require_cuda():
    try:
        import torch
    except ImportError as exc:
        raise SystemExit('CUDA training requires PyTorch with CUDA support. Use --device cpu or install PyTorch.') from exc
    if not torch.cuda.is_available():
        raise SystemExit('CUDA is unavailable in this Python environment. Try --device cpu.')
    return torch


def frozen_qkv_cache(weights, position):
    """Tabulate the first projection for each (token, position), including padding."""
    import torch
    import torch.nn.functional as F
    embedding, qkv = weights[:2]
    if embedding.requires_grad or qkv.requires_grad or position.requires_grad:
        raise ValueError('Cannot cache a trainable projection')
    h = embedding[:, None] + position
    projected = F.rms_norm(h, (h.size(-1),), eps=1e-5) @ qkv
    return projected.flatten(0, 1), torch.arange(len(position), device=position.device)


def logits_for(params, batch, position, *, tail=None, qkv_cache=None):
    import torch.nn.functional as F
    width = (position.shape[-1],)
    # batch is [time+1, batch]; the last class remains in the softmax
    # denominator, but targets equal to that padding ID contribute no loss.
    tokens = batch.T
    h = F.embedding(tokens[:, :-1], params[0]) + position[:len(batch)-1]
    for i in range(1, len(params)-1, 4):
        qkv, projection, up, down = params[i:i+4]
        if i == 1 and qkv_cache is not None:
            # Training batches always begin at position zero, even for short buckets.
            table, offsets = qkv_cache
            ids = tokens[:, :-1] * len(offsets) + offsets[:h.size(1)]
            projected = F.embedding(ids, table)
        else:
            a = F.rms_norm(h, width, eps=1e-5)
            projected = a @ qkv
        q, k, v = projected.chunk(3, dim=-1)
        mixed = F.scaled_dot_product_attention(
            q.unsqueeze(1), k.unsqueeze(1), v.unsqueeze(1), is_causal=True
        ).squeeze(1)
        # After the final attention, rows no longer interact. Context checks
        # only score the last eight, so skip the other projections and FFN.
        if tail is not None and i == len(params)-5:
            h, mixed = h[:, -tail:], mixed[:, -tail:]
        h = h + mixed @ projection
        b = F.rms_norm(h, width, eps=1e-5)
        h = h + F.relu(b @ up) @ down
    return F.rms_norm(h, width, eps=1e-5) @ params[-1]


def objective(params, batch, position, *, qkv_cache=None):
    import torch.nn.functional as F
    logits = logits_for(params, batch, position, qkv_cache=qkv_cache)
    return F.cross_entropy(logits.flatten(0, 1), batch.T[:, 1:].reshape(-1),
                           ignore_index=params[0].size(0)-1)


@cache
def _capture_stream(device):
    # Comparisons run sequentially. A fresh stream for each trial leaves a
    # separate cuBLAS workspace allocated and inflates later memory peaks.
    import torch
    return torch.cuda.Stream(device=device)


def training_step(weights, position, optimizer, *, graph_batch=None, cache_frozen_qkv=False):
    """Return one Adam update. Inputs here are [batch, time+1]."""
    import torch
    cache = frozen_qkv_cache(weights, position) if cache_frozen_qkv else None

    def update(rows):
        optimizer.zero_grad(set_to_none=True)
        loss = objective(weights, rows.T, position, qkv_cache=cache)
        loss.backward()
        optimizer.step()
        return loss.detach()

    if graph_batch is None:
        return update

    # Capture only the common shape. Short buckets and the last partial
    # batch still use their exact shapes and share the same Adam state.
    fixed = torch.empty((graph_batch, tf.T+1), dtype=torch.long, device='cuda')
    stream = _capture_stream(position.device)
    graph = None
    warmup = 3
    result = None

    def replay(rows):
        nonlocal graph, warmup, result
        if rows.shape != fixed.shape:
            return update(rows.long())
        fixed.copy_(rows)
        if warmup:
            # These are real updates, including after a checkpoint restore.
            current = torch.cuda.current_stream()
            stream.wait_stream(current)
            with torch.cuda.stream(stream):
                loss = update(fixed)
            current.wait_stream(stream)
            warmup -= 1
            return loss
        if graph is None:
            graph = torch.cuda.CUDAGraph()
            with torch.cuda.graph(graph, stream=stream):
                result = update(fixed)
        # Capture records operations without executing the update. Replay
        # even on the first call, and preserve the loss before it is reused.
        graph.replay()
        return result.clone()

    return replay


def fit_cuda(params, batches, lr, report):
    torch = require_cuda()
    print('CUDA:', torch.cuda.get_device_name(), 'PyTorch', torch.__version__, flush=True)
    weights = [torch.tensor(w, device='cuda', requires_grad=True) for w in params]
    position = torch.as_tensor(tf.pos, device='cuda')
    optimizer = torch.optim.Adam(weights, lr=lr, fused=True)
    for step, batch in enumerate(batches, 1):
        # Keep input staging asynchronous; only progress reports need a sync.
        ids = torch.from_numpy(batch).to(device='cuda', dtype=torch.long, non_blocking=True)
        optimizer.zero_grad(set_to_none=True)
        loss = objective(weights, ids, position)
        loss.backward()
        optimizer.step()
        report(step, loss.detach())
    for dst, weight in zip(params, weights):
        np.copyto(dst, weight.detach().cpu().numpy())
