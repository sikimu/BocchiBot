"""Parse CPU settings before NumPy loads its BLAS library."""
import argparse
import os

DEFAULT_STEPS = 1000


def options(*, ndl=False):
    parser = argparse.ArgumentParser()
    if ndl:
        parser.add_argument('--compressed', action='store_true', help='Use the smaller NPZ')
        parser.add_argument('--train', action='store_true', help='Save a separate NDL model')
    parser.add_argument('--benchmark', action='store_true', help='Run training without saving a model')
    parser.add_argument('--steps', type=int, default=DEFAULT_STEPS)
    parser.add_argument('--device', choices=('cpu', 'cuda'), default='cpu')
    parser.add_argument('--threads', type=int, default=1, help='CPU BLAS threads')
    args = parser.parse_args()
    if args.steps < 1 or args.threads < 1:
        parser.error('--steps and --threads must be positive')
    if ndl and args.train and args.benchmark:
        parser.error('choose either --train or --benchmark')
    if args.device == 'cuda' and args.threads != 1:
        parser.error('--threads is for CPU training')
    for name in ('OPENBLAS_NUM_THREADS', 'MKL_NUM_THREADS', 'OMP_NUM_THREADS'):
        os.environ[name] = str(args.threads)
    return args
