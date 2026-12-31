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
    embedding, qkv, projection, up, down, output = params
    # batch is [time+1, batch]; the last class remains in the softmax
    # denominator, but targets equal to that padding ID contribute no loss.
    tokens = batch.T
    h = F.embedding(tokens[:, :-1], embedding) + position[:len(batch)-1]
    a = F.rms_norm(h, (tf.D,), eps=1e-5)
    q, k, v = (a @ qkv).chunk(3, dim=-1)
    mixed = F.scaled_dot_product_attention(
        q.unsqueeze(1), k.unsqueeze(1), v.unsqueeze(1), is_causal=True
    ).squeeze(1)
    h = h + mixed @ projection
    b = F.rms_norm(h, (tf.D,), eps=1e-5)
    h = h + F.relu(b @ up) @ down
    return F.rms_norm(h, (tf.D,), eps=1e-5) @ output


def objective(params, batch, position):
    import torch.nn.functional as F
    logits = logits_for(params, batch, position)
    return F.cross_entropy(logits.flatten(0, 1), batch.T[:, 1:].reshape(-1),
                           ignore_index=params[0].size(0)-1)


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
