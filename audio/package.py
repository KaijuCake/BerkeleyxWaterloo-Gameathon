"""Bundle the current offline player or its WAV masters using the Python standard library."""
import argparse
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parent


def package(kind, output):
    source = ROOT / 'flip-side' / kind
    name = 'Audio-Review' if kind == 'review' else 'WAV-Masters'
    destination = output / f'Flip-Side-{name}-v3.zip'
    output.mkdir(parents=True, exist_ok=True)
    if destination.resolve().is_relative_to(source.resolve()):
        raise ValueError('Choose an output directory outside the asset folder.')
    with ZipFile(destination, 'w', ZIP_DEFLATED, compresslevel=2) as archive:
        for path in sorted(source.rglob('*')):
            relative = path.relative_to(source)
            if path.is_file() and not any(part.startswith('.') for part in relative.parts):
                archive.write(path, relative)
    print(destination)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('kind', choices=['review', 'masters'])
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    package(args.kind, args.output)
