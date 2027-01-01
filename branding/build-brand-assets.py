#!/usr/bin/env python3
"""Renders the fork's cat logo into every graphic of the web frontend, the
mobile web and the notification mails, keeping the name and the size each file
has upstream. The written paths end up in branding/generated.txt.
Needs rsvg-convert (librsvg2-bin) and ImageMagick 7 (magick).

Usage: python3 -I branding/build-brand-assets.py --cat <path/to/cat.svg>
cat.svg lives in the app fork (branding/fork/cat.svg); place(), glyph() and the
variants are copies from its build-fork-icons.py. Run this again after merging
upstream or after changing branding/brand.json."""
import argparse
import json
import os
import re
import struct
import subprocess
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BLUE = '#196AFF'
TEXT_COLOR = '#262626'
FONT = 'font-family="Quicksand, sans-serif" font-weight="600"'
FONT_DIR = os.path.join(ROOT, 'frontend/originalMedia/fonts')

ASSETS = 'frontend/src/assets'
ICONS = 'frontend/public/images/icons'


# The cat's drawing spans about x 150..874, y 120..851; (512, 490) is its
# middle. place() centres it at (cx, cy) with the given scale.
def place(scale, cx=512, cy=512):
    return f'translate({cx} {cy}) scale({scale}) translate(-512 -490)'


CAT = '<use href="#cat"/>'
CAT_WIDTH = 724


def glyph(transform, mask_id, color='#fff'):
    """One-colour glyph: the silhouette with the eyes, nose and mouth cut out."""
    return (f'<g transform="{transform}"><mask id="{mask_id}">'
            '<g fill="#fff"><use href="#silhouette"/></g><g fill="#000"><use href="#cutouts"/></g></mask>'
            f'<rect x="-1024" y="-1024" width="3072" height="3072" fill="{color}" mask="url(#{mask_id})"/></g>')


# All on a 1024 x 1024 canvas.
LOGO = (f'<circle cx="512" cy="512" r="512" fill="{BLUE}"/>'
        f'<g transform="{place(1.12, cy=528)}">{CAT}</g>')
IOS = f'<rect width="1024" height="1024" fill="{BLUE}"/><g transform="{place(1.28, cy=515)}">{CAT}</g>'
# Everything inside the safe zone of maskable icons.
MASKABLE = f'<rect width="1024" height="1024" fill="{BLUE}"/><g transform="{place(0.93, cy=525)}">{CAT}</g>'
MONOCHROME = glyph(place(1.01), 'mono')
TRACKING = LOGO + '<circle cx="194.56" cy="829.44" r="194.56" fill="#FF4136"/>'

RGB, RGBA = 2, 6

# path: (drawing, PNG colour type)
PNGS = {
    'frontend/src/views/migrate/icons/vikunja-file.png': (LOGO, RGBA),
    **{f'{ICONS}/{name}.png': (LOGO, RGBA) for name in (
        'android-chrome-192x192', 'android-chrome-512x512', 'favicon-16x16', 'favicon-32x32',
        'msapplication-icon-144x144')},
    f'{ICONS}/mstile-150x150.png': (f'<g transform="translate(227.56 227.56) scale({150 / 270})">{LOGO}</g>', RGBA),
    f'{ICONS}/favicon-tracking-32x32.png': (TRACKING, RGBA),
    **{f'{ICONS}/apple-touch-icon{size}.png': (IOS, RGB) for size in (
        '', '-60x60', '-76x76', '-120x120', '-152x152', '-180x180')},
    **{f'mobile/public/{name}.png': (IOS, RGB) for name in ('apple-touch-icon', 'icon-192', 'icon-512')},
    f'{ICONS}/icon-maskable.png': (MASKABLE, RGB),
    'mobile/public/icon-maskable-512.png': (MASKABLE, RGB),
    f'{ICONS}/badge-monochrome.png': (MONOCHROME, RGBA),
}


def cat_on_gradient(width, height, top, bottom, share):
    """The cat in the middle of a vertical gradient, share of the width wide."""
    return ('<linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">'
            f'<stop offset="0" stop-color="{top}"/><stop offset="1" stop-color="{bottom}"/></linearGradient>'
            f'<rect width="{width}" height="{height}" fill="url(#bg)"/>'
            f'<g transform="{place(share * width / CAT_WIDTH, width / 2, height / 2)}">{CAT}</g>')


def name_text(name, x, y, nominal, available, fill):
    size = round(min(nominal, available / (0.58 * len(name))), 1)
    return f'<text x="{x}" y="{y}" fill="{fill}" {FONT} font-size="{size}">{name}</text>'


def svg(defs, body, attributes, prefix=''):
    document = f'<svg xmlns="http://www.w3.org/2000/svg" {attributes}>{defs}{body}</svg>\n'
    if prefix:
        # The web app inlines several of these into one page, ids must not clash.
        document = re.sub(r'(id="|href="#|url\(#)', rf'\g<1>{prefix}-', document)
    return document


def svg_files(defs, name):
    logo = f'<g transform="scale({256 / 1024})">{LOGO}</g>'
    logo_full = (f'<title>{name}</title><g transform="scale({256.8 / 1024})">{LOGO}</g>'
                 + name_text(name, 300, 180, 150, 560, 'currentColor'))
    # The cat as in LOGO, without the blue circle, 95 % of the width.
    llama = f'<g transform="{place(round(0.95 * 145.4 / CAT_WIDTH, 4), 72.7, 102.25)}">{CAT}</g>'
    # A circle of radius 150 around (150, 156), with the cat as in LOGO.
    llama_cool = f'<g transform="translate(0 6) scale({300 / 1024})">{LOGO}</g>'
    # Safari's pinned tab takes the shape only, in black.
    pinned = f'<g transform="scale({16 / 1024})">{glyph(place(1.4), "mask", "#000")}</g>'
    return {
        f'{ASSETS}/logo-full.svg': svg(
            defs, logo_full, 'role="img" viewBox="0 0 872.6 256.8" width="872.6" height="256.8"', 'logo-full'),
        f'{ASSETS}/logo.svg': svg(defs, logo, 'viewBox="0 0 256 256" width="256" height="256"', 'logo'),
        f'{ASSETS}/llama.svg': svg(defs, llama, 'width="145.4" height="204.5"', 'llama'),
        f'{ASSETS}/llama-cool.svg': svg(defs, llama_cool, 'width="300" height="312.6"', 'llama-cool'),
        f'{ICONS}/safari-pinned-tab.svg': svg(defs, pinned, 'viewBox="0 0 16 16"', 'pinned'),
    }


def image_size(path):
    out = subprocess.run(['magick', 'identify', '-format', '%w %h', path],
                         check=True, capture_output=True, text=True).stdout
    return tuple(int(value) for value in out.split())


class Renderer:
    def __init__(self, defs, tmp):
        self.defs = defs
        self.tmp = tmp
        # Only the fonts of the repository, so that the result does not depend on the machine.
        config = os.path.join(tmp, 'fonts.conf')
        with open(config, 'w', encoding='utf-8') as f:
            f.write(f'<?xml version="1.0"?><fontconfig><dir>{FONT_DIR}</dir>'
                    f'<cachedir>{tmp}/font-cache</cachedir></fontconfig>')
        self.env = {**os.environ, 'FONTCONFIG_FILE': config}

    def png(self, body, view, size, colour_type, target):
        """Draws body (in view units) at four times the size and scales it down."""
        width, height = size
        factor = max(1, min(4, 4096 // max(size)))
        source = os.path.join(self.tmp, 'source.svg')
        large = os.path.join(self.tmp, 'large.png')
        with open(source, 'w', encoding='utf-8') as f:
            f.write(svg(self.defs, body, f'viewBox="0 0 {view[0]} {view[1]}" width="{view[0]}" height="{view[1]}"'))
        subprocess.run(['rsvg-convert', '-w', str(width * factor), '-h', str(height * factor), '-o', large, source],
                       check=True, env=self.env)
        command = ['magick', large, '-filter', 'Lanczos', '-resize', f'{width}x{height}!']
        if body == MONOCHROME:
            # Lanczos rings: only the alpha may vary, the colour stays white.
            command += ['-fill', 'white', '-colorize', '100%']
        if colour_type == RGB:
            command += ['-background', BLUE, '-alpha', 'remove', '-alpha', 'off']
        command += ['-strip', '-depth', '8', '-define', f'png:color-type={colour_type}', f'PNG:{target}']
        subprocess.run(command, check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cat', required=True, help='path of cat.svg')
    args = parser.parse_args()

    with open(args.cat, encoding='utf-8') as f:
        defs = re.search(r'<defs>.*</defs>', f.read(), re.S).group(0)
    with open(os.path.join(ROOT, 'branding/brand.json'), encoding='utf-8') as f:
        # The Go package restricts the name to characters which are safe in XML.
        name = json.load(f)['name']

    written = []

    def target(path):
        written.append(path)
        return os.path.join(ROOT, path)

    for path, document in svg_files(defs, name).items():
        with open(target(path), 'w', encoding='utf-8') as f:
            f.write(document)

    with tempfile.TemporaryDirectory() as tmp:
        render = Renderer(defs, tmp)
        canvas = (1024, 1024)
        for path, (body, colour_type) in PNGS.items():
            size = image_size(os.path.join(ROOT, path))
            render.png(body, canvas, size, colour_type, target(path))

        mail = (f'<g transform="scale({75 / 1024})">{LOGO}</g>'
                + name_text(name, 90, 52, 44, 155, TEXT_COLOR))
        render.png(mail, (250, 75), (250, 75), RGBA, target('pkg/notifications/logo.png'))

        for path, size, top, bottom, share in (
                (f'{ASSETS}/no-auth-image.jpg', (900, 1184), BLUE, '#0D4FD1', 0.6),
                (f'{ASSETS}/llama-nightscape.jpg', (1920, 1920), '#0E141C', '#1A2A44', 0.358)):
            png = os.path.join(tmp, 'photo.png')
            render.png(cat_on_gradient(*size, top, bottom, share), size, size, RGB, png)
            subprocess.run(['magick', png, '-strip', '-quality', '90', f'JPEG:{target(path)}'], check=True)

        # An ICO file with one embedded PNG.
        png = os.path.join(tmp, 'favicon.png')
        render.png(LOGO, canvas, (256, 256), RGBA, png)
        with open(png, 'rb') as f:
            data = f.read()
        with open(target('frontend/public/favicon.ico'), 'wb') as f:
            # Header, then one entry: 0 x 0 means 256 x 256, the image starts at byte 22.
            f.write(struct.pack('<HHHBBBBHHII', 0, 1, 1, 0, 0, 0, 0, 1, 32, len(data), 22) + data)

    with open(os.path.join(ROOT, 'branding/generated.txt'), 'w', encoding='utf-8') as f:
        f.write('# written by branding/build-brand-assets.py\n')
        f.writelines(f'{path}\n' for path in sorted(written))
    print(f'{len(written)} files written')


if __name__ == '__main__':
    main()
