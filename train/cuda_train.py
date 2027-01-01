"""Optional PyTorch CUDA backend for the same float32 TRF2 model."""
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


def logits_for(params, batch, position):
    import torch.nn.functional as F
    width = (position.shape[-1],)
    # batch is [time+1, batch]; the last class remains in the softmax
    # denominator, but targets equal to that padding ID contribute no loss.
    tokens = batch.T
    h = F.embedding(tokens[:, :-1], params[0]) + position[:len(batch)-1]
    for i in range(1, len(params)-1, 4):
        qkv, projection, up, down = params[i:i+4]
        a = F.rms_norm(h, width, eps=1e-5)
        q, k, v = (a @ qkv).chunk(3, dim=-1)
        mixed = F.scaled_dot_product_attention(
            q.unsqueeze(1), k.unsqueeze(1), v.unsqueeze(1), is_causal=True
        ).squeeze(1)
        h = h + mixed @ projection
        b = F.rms_norm(h, width, eps=1e-5)
        h = h + F.relu(b @ up) @ down
    return F.rms_norm(h, width, eps=1e-5) @ params[-1]


def objective(params, batch, position):
    import torch.nn.functional as F
    logits = logits_for(params, batch, position)
    return F.cross_entropy(logits.flatten(0, 1), batch.T[:, 1:].reshape(-1),
                           ignore_index=params[0].size(0)-1)


def training_step(weights, position, optimizer, *, graph_batch=None):
    """Return one Adam update. Inputs here are [batch, time+1]."""
    import torch

    def update(rows):
        optimizer.zero_grad(set_to_none=True)
        loss = objective(weights, rows.T, position)
        loss.backward()
        optimizer.step()
        return loss.detach()

    if graph_batch is None:
        return update

    # Capture only the common shape. Short buckets and the last partial
    # batch still use their exact shapes and share the same Adam state.
    fixed = torch.empty((graph_batch, tf.T+1), dtype=torch.long, device='cuda')
    stream = torch.cuda.Stream()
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
