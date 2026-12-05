#!/usr/bin/env python3
"""Offscreen preview of skyfield.js (macOS, no browser, no server).

tools/export.mjs prints the module's real shader sources and the uniforms its
own frameUniforms() computes; this script compiles that GLSL through CGL
(desktop OpenGL 4.1 core via ctypes; only the '#version 300 es' line is
swapped), draws the full-screen triangle at the module's buffer scale into an
offscreen framebuffer, scales it up to CSS size the way a browser does
(bilinear) and writes PNGs. Same approach as workspace/home/sketches/sky/tools.

  python3 render.py                                   # research, scroll 0 / 0.5 / 1, 1440x900
  python3 render.py --presets all --scrolls 0 --montage
  python3 render.py --text --stats                    # sample page type on top; contrast in the column
  python3 render.py --check                           # compile every tier, draw nothing (tests)
  python3 render.py --time 60                         # GPU ms per frame

Desktop GLSL accepts implicit int-to-float conversions that WebGL rejects:
keep float literals explicit (tests/skyfield.test.mjs lints for it).
Needs: node, numpy, Pillow.
"""

import argparse
import ctypes as C
import json
import os
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.abspath(os.path.join(HERE, '..', '..', 'home', '_dev', 'skyfield'))

GLF = C.CDLL('/System/Library/Frameworks/OpenGL.framework/OpenGL')
GL_FRAMEBUFFER, GL_RENDERBUFFER, GL_RGBA8, GL_RGBA32F = 0x8D40, 0x8D41, 0x8058, 0x8814
GL_COLOR_ATTACHMENT0, GL_FRAMEBUFFER_COMPLETE = 0x8CE0, 0x8CD5
GL_FRAGMENT_SHADER, GL_VERTEX_SHADER = 0x8B30, 0x8B31
GL_COMPILE_STATUS, GL_LINK_STATUS, GL_INFO_LOG_LENGTH = 0x8B81, 0x8B82, 0x8B84
GL_FLOAT, GL_TRIANGLES, GL_RGBA, GL_UNSIGNED_BYTE, GL_BLEND, GL_ONE = 0x1406, 0x0004, 0x1908, 0x1401, 0x0BE2, 1


def _fn(name, res, *args):
    f = getattr(GLF, name)
    f.restype = res
    f.argtypes = list(args)
    return f


u, i_, fp = C.c_uint, C.c_int, C.POINTER(C.c_float)
CGLChoosePixelFormat = _fn('CGLChoosePixelFormat', C.c_int, C.POINTER(C.c_int), C.POINTER(C.c_void_p), C.POINTER(C.c_int))
CGLCreateContext = _fn('CGLCreateContext', C.c_int, C.c_void_p, C.c_void_p, C.POINTER(C.c_void_p))
CGLSetCurrentContext = _fn('CGLSetCurrentContext', C.c_int, C.c_void_p)
glGenFramebuffers = _fn('glGenFramebuffers', None, i_, C.POINTER(u))
glBindFramebuffer = _fn('glBindFramebuffer', None, u, u)
glGenRenderbuffers = _fn('glGenRenderbuffers', None, i_, C.POINTER(u))
glBindRenderbuffer = _fn('glBindRenderbuffer', None, u, u)
glRenderbufferStorage = _fn('glRenderbufferStorage', None, u, u, i_, i_)
glFramebufferRenderbuffer = _fn('glFramebufferRenderbuffer', None, u, u, u, u)
glCheckFramebufferStatus = _fn('glCheckFramebufferStatus', u, u)
glDeleteFramebuffers = _fn('glDeleteFramebuffers', None, i_, C.POINTER(u))
glDeleteRenderbuffers = _fn('glDeleteRenderbuffers', None, i_, C.POINTER(u))
glCreateShader = _fn('glCreateShader', u, u)
glShaderSource = _fn('glShaderSource', None, u, i_, C.POINTER(C.c_char_p), C.c_void_p)
glCompileShader = _fn('glCompileShader', None, u)
glGetShaderiv = _fn('glGetShaderiv', None, u, u, C.POINTER(i_))
glGetShaderInfoLog = _fn('glGetShaderInfoLog', None, u, i_, C.c_void_p, C.c_char_p)
glCreateProgram = _fn('glCreateProgram', u)
glAttachShader = _fn('glAttachShader', None, u, u)
glLinkProgram = _fn('glLinkProgram', None, u)
glGetProgramiv = _fn('glGetProgramiv', None, u, u, C.POINTER(i_))
glGetProgramInfoLog = _fn('glGetProgramInfoLog', None, u, i_, C.c_void_p, C.c_char_p)
glUseProgram = _fn('glUseProgram', None, u)
glGetUniformLocation = _fn('glGetUniformLocation', i_, u, C.c_char_p)
glUniform1f = _fn('glUniform1f', None, i_, C.c_float)
glUniform2fv = _fn('glUniform2fv', None, i_, i_, fp)
glUniform3fv = _fn('glUniform3fv', None, i_, i_, fp)
glUniform4fv = _fn('glUniform4fv', None, i_, i_, fp)
glUniformMatrix3fv = _fn('glUniformMatrix3fv', None, i_, i_, C.c_ubyte, fp)
glGenVertexArrays = _fn('glGenVertexArrays', None, i_, C.POINTER(u))
glBindVertexArray = _fn('glBindVertexArray', None, u)
glViewport = _fn('glViewport', None, i_, i_, i_, i_)
glDrawArrays = _fn('glDrawArrays', None, u, i_, i_)
glReadPixels = _fn('glReadPixels', None, i_, i_, i_, i_, u, u, C.c_void_p)
glFinish = _fn('glFinish', None)
glEnable = _fn('glEnable', None, u)
glDisable = _fn('glDisable', None, u)
glBlendFunc = _fn('glBlendFunc', None, u, u)


def make_context():
    attrs = (C.c_int * 8)(99, 0x4100, 8, 24, 11, 8, 73, 0)  # GL 4.1 core, RGBA8, accelerated
    pix, n, ctx = C.c_void_p(), C.c_int(), C.c_void_p()
    if CGLChoosePixelFormat(attrs, C.byref(pix), C.byref(n)) != 0 or not pix:
        sys.exit('CGLChoosePixelFormat failed')
    if CGLCreateContext(pix, None, C.byref(ctx)) != 0:
        sys.exit('CGLCreateContext failed')
    CGLSetCurrentContext(ctx)
    vao = u()
    glGenVertexArrays(1, C.byref(vao))
    glBindVertexArray(vao)  # core profile needs one bound; the triangle comes from gl_VertexID
    return ctx


def desktop(src):
    return src.replace('#version 300 es', '#version 410', 1)


def compile_shader(kind, src):
    s = glCreateShader(kind)
    b = C.c_char_p(src.encode())
    glShaderSource(s, 1, C.byref(b), None)
    glCompileShader(s)
    ok = C.c_int()
    glGetShaderiv(s, GL_COMPILE_STATUS, C.byref(ok))
    if not ok.value:
        ln = C.c_int()
        glGetShaderiv(s, GL_INFO_LOG_LENGTH, C.byref(ln))
        buf = C.create_string_buffer(max(1, ln.value))
        glGetShaderInfoLog(s, ln.value, None, buf)
        log = buf.value.decode(errors='replace')
        print(log, file=sys.stderr)
        import re
        lines = src.split('\n')
        for m in re.finditer(r'0:(\d+):', log):
            k = int(m.group(1))
            print(f'{k}: {lines[k - 1] if k - 1 < len(lines) else ""}', file=sys.stderr)
        sys.exit('shader compile failed')
    return s


_programs = {}


def program(d):
    key = (d['tier'], hash(d['frag']))
    if key not in _programs:
        p = glCreateProgram()
        glAttachShader(p, compile_shader(GL_VERTEX_SHADER, desktop(d['vert'])))
        glAttachShader(p, compile_shader(GL_FRAGMENT_SHADER, desktop(d['frag'])))
        glLinkProgram(p)
        ok = C.c_int()
        glGetProgramiv(p, GL_LINK_STATUS, C.byref(ok))
        if not ok.value:
            buf = C.create_string_buffer(4096)
            glGetProgramInfoLog(p, 4096, None, buf)
            sys.exit('link failed: ' + buf.value.decode(errors='replace'))
        _programs[key] = p
    return _programs[key]


def farr(v):
    return (C.c_float * len(v))(*v)


def set_uniforms(p, d, linear):
    for name, uu in d['uniforms'].items():
        l = glGetUniformLocation(p, name.encode())
        if l < 0:
            continue
        t, v = uu['t'], uu['v']
        if linear and name in ('uEncode', 'uDither'):
            v = [0]
        if t == 'f':
            glUniform1f(l, v[0])
        elif t == 'v2':
            glUniform2fv(l, 1, farr(v))
        elif t == 'v3':
            glUniform3fv(l, 1, farr(v))
        elif t in ('v4', 'v4a'):
            glUniform4fv(l, len(v) // 4, farr(v))
        elif t in ('m3', 'm3a'):
            glUniformMatrix3fv(l, len(v) // 9, 0, farr(v))


def render(d, linear=False, timing=0):
    import numpy as np
    w, h = d['w'], d['h']
    p = program(d)
    glUseProgram(p)
    set_uniforms(p, d, linear)
    fmt = GL_RGBA32F if linear else GL_RGBA8
    fbo, rb = u(), u()
    glGenFramebuffers(1, C.byref(fbo))
    glGenRenderbuffers(1, C.byref(rb))
    glBindRenderbuffer(GL_RENDERBUFFER, rb)
    glRenderbufferStorage(GL_RENDERBUFFER, fmt, w, h)
    glBindFramebuffer(GL_FRAMEBUFFER, fbo)
    glFramebufferRenderbuffer(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_RENDERBUFFER, rb)
    if glCheckFramebufferStatus(GL_FRAMEBUFFER) != GL_FRAMEBUFFER_COMPLETE:
        sys.exit('framebuffer incomplete')
    glViewport(0, 0, w, h)
    glDisable(GL_BLEND)
    glDrawArrays(GL_TRIANGLES, 0, 3)
    glFinish()
    if linear:
        buf = (C.c_float * (w * h * 4))()
        glReadPixels(0, 0, w, h, GL_RGBA, GL_FLOAT, buf)
        img = np.frombuffer(buf, dtype=np.float32).reshape(h, w, 4)
    else:
        buf = (C.c_ubyte * (w * h * 4))()
        glReadPixels(0, 0, w, h, GL_RGBA, GL_UNSIGNED_BYTE, buf)
        img = np.frombuffer(buf, dtype=np.uint8).reshape(h, w, 4)
    ms = None
    if timing:
        glEnable(GL_BLEND)
        glBlendFunc(GL_ONE, GL_ONE)  # additive, so the driver cannot drop overdrawn frames
        for _ in range(5):
            glDrawArrays(GL_TRIANGLES, 0, 3)
        glFinish()
        best = 1e9
        for _ in range(3):
            t0 = time.perf_counter()
            for _ in range(timing):
                glDrawArrays(GL_TRIANGLES, 0, 3)
            glFinish()
            best = min(best, (time.perf_counter() - t0) * 1000 / timing)
        ms = best
        glDisable(GL_BLEND)
    glDeleteFramebuffers(1, C.byref(fbo))
    glDeleteRenderbuffers(1, C.byref(rb))
    return np.flipud(img).copy(), ms


def export(a, tier=None):
    cmd = ['node', os.path.join(HERE, 'export.mjs'), '--presets', a.presets, '--scrolls', a.scrolls, '--w', str(a.w), '--h', str(a.h),
           '--dpr', str(a.dpr), '--tier', str(a.tier if tier is None else tier), '--column', a.column, '--pointer', a.pointer]
    if a.t is not None:
        cmd += ['--t', str(a.t)]
    if a.seed is not None:
        cmd += ['--seed', str(a.seed)]
    if a.scale:
        cmd += ['--scale', str(a.scale)]
    if a.override:
        cmd += ['--override', a.override]
    if a.boxes:
        cmd += ['--boxes', a.boxes]
    r = subprocess.run(cmd, cwd=HERE, capture_output=True, text=True)
    if r.returncode != 0:
        sys.exit(r.stderr)
    return json.loads(r.stdout)


# ------------------------------------------------------------ page mock-up

def font(path, px, variation=None):
    from PIL import ImageFont
    try:
        f = ImageFont.truetype(path, int(px))
        if variation:
            try:
                f.set_variation_by_name(variation)
            except Exception:
                pass
        return f
    except OSError:
        return ImageFont.load_default()


def overlay_page(im, d):
    """Rough Research page type in the night-instrument tokens, for legibility checks."""
    from PIL import ImageDraw
    dr = ImageDraw.Draw(im)
    sans, mono = '/System/Library/Fonts/SFNS.ttf', '/System/Library/Fonts/SFNSMono.ttf'
    ink, muted, faint, line, accent = (236, 233, 225), (182, 178, 200), (147, 143, 173), (41, 38, 74), (57, 240, 166)
    W = d['cssW']
    l, r = d['column'] or (int(W * 0.17), int(W * 0.83))
    off = -int(d['scroll'] * 1400)  # the page scrolls; the type moves with it
    dr.text((36, 18), 'Richard Zhu', font=font(sans, 19, 'Semibold'), fill=ink)
    x = W - 36
    for item in reversed(['About', 'Projects', 'Research', 'Art', 'Fun', 'Blog']):
        f = font(sans, 15)
        x -= dr.textlength(item, font=f) + 18
        dr.text((x, 20), item, font=f, fill=ink if item == 'Research' else muted)

    def para(y, text, size, fill, x0, width, lh=1.6, f=None):
        f = f or font(sans, size)
        words, cur = text.split(), ''
        for wd in words:
            t = (cur + ' ' + wd).strip()
            if dr.textlength(t, font=f) > width:
                dr.text((x0, y), cur, font=f, fill=fill)
                y += size * lh
                cur = wd
            else:
                cur = t
        dr.text((x0, y), cur, font=f, fill=fill)
        return y + size * lh

    y = 120 + off
    dr.text((l, y), '03  RESEARCH', font=font(mono, 12), fill=muted)
    dr.text((l, y + 26), 'Research', font=font(sans, 89, 'Semibold'), fill=ink)
    y = para(y + 150, 'Machine learning, statistics and AI evaluation: what I study, what I have published, and the methods I keep coming back to.', 21, muted, l, 640, 1.5)
    body = 'I work on how to measure what a model has learned. My recent work estimates ability from noisy benchmark results and asks when a leaderboard can be trusted. Before that I trained convolutional networks on brain imaging data at UNC, which taught me to distrust a single number and to look at the errors one by one.'
    rail = int(l + (r - l) * 4 / 12)
    for k, name in enumerate(['Experience', 'Publication', 'Methods', 'Tools']):
        y += 70
        dr.line([(l, y), (r, y)], fill=line, width=1)
        for tx in range(l, r, 8):
            dr.line([(tx, y), (tx, y + (6 if (tx - l) % 80 == 0 else 3))], fill=line, width=1)
        y += 34
        dr.text((l, y + 6), f'03.{k + 1}', font=font(mono, 12), fill=faint)
        dr.text((l, y + 26), name, font=font(sans, 35, 'Semibold'), fill=ink)
        yy = para(y + 4, body, 18, ink, rail, min(612, r - rail))
        yy = para(yy + 6, 'Read the paper and the code', 18, accent, rail, 600)
        y = max(yy, y + 120)
    return im


def lum(a):
    return 0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]


def contrast(fg, bg):
    return (fg + 0.05) / (bg + 0.05)


def srgb_lum(rgb):
    c = [((v / 255 + 0.055) / 1.055) ** 2.4 if v / 255 > 0.04045 else v / 255 / 12.92 for v in rgb]
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]


def main():
    from PIL import Image
    import numpy as np
    ap = argparse.ArgumentParser()
    ap.add_argument('--presets', default='research')
    ap.add_argument('--scrolls', default='0,0.5,1')
    ap.add_argument('--w', type=int, default=1440)
    ap.add_argument('--h', type=int, default=900)
    ap.add_argument('--dpr', type=float, default=1)
    ap.add_argument('--tier', type=int, default=2)
    ap.add_argument('--scale', type=float, default=0, help='buffer px per CSS px (default: the module\'s own)')
    ap.add_argument('--t', type=float, default=None)
    ap.add_argument('--seed', type=int, default=None)
    ap.add_argument('--column', default='249,1191', help="reading column in CSS px, or 'none'")
    ap.add_argument('--pointer', default='0,0')
    ap.add_argument('--suffix', default='')
    ap.add_argument('--boxes', default='', help="extra quiet boxes 'x0,y0,x1,y1;...' (CSS px, y down)")
    ap.add_argument('--override', default='', help='JSON merged into the preset (tuning)')
    ap.add_argument('--out', default=OUT)
    ap.add_argument('--text', action='store_true', help='also write a copy with sample page type')
    ap.add_argument('--stats', action='store_true')
    ap.add_argument('--montage', action='store_true')
    ap.add_argument('--time', type=int, default=0)
    ap.add_argument('--check', action='store_true', help='compile every tier and exit')
    a = ap.parse_args()

    make_context()
    if a.check:
        for t in (0, 1, 2):
            a.w, a.h = 64, 40
            d = export(a, t)[0]
            render(d)
            print(f'tier {t}: compiled and drew')
        return

    os.makedirs(a.out, exist_ok=True)
    tiles = []
    for d in export(a):
        img, ms = render(d, timing=a.time)
        im = Image.fromarray(img[..., :3])
        if (im.width, im.height) != (d['cssW'], d['cssH']):
            im = im.resize((d['cssW'], d['cssH']), Image.BILINEAR)
        name = f"{d['preset']}-s{int(round(d['scroll'] * 100)):03d}" + (f'-{a.suffix}' if a.suffix else '')
        path = os.path.join(a.out, name + '.png')
        im.save(path)
        tiles.append((name, im))
        line = f"{name}: tier {d['tier']} buffer {d['w']}x{d['h']} (x{d['scale']:.3f}) -> {path}"
        if ms is not None:
            line += f'  {ms:.2f} ms/frame'
        if a.text:
            overlay_page(im.copy(), d).save(os.path.join(a.out, name + '-text.png'))
        if a.stats:
            lin, _ = render(d, linear=True)
            L = lum(lin)
            line += f"\n   all: lum p50 {np.percentile(L, 50):.4f} p99 {np.percentile(L, 99):.3f} max {L.max():.3f}"
            if d['column']:
                x0, x1 = int(d['column'][0] * d['scale']), int(d['column'][1] * d['scale'])
                Lc = L[:, x0:x1]
                Lm = np.concatenate([L[:, :max(1, x0 - 8)], L[:, x1 + 8:]], axis=1)
                line += f"\n   column: lum p50 {np.percentile(Lc, 50):.4f} p99.9 {np.percentile(Lc, 99.9):.4f} max {Lc.max():.4f}"
                for nm, rgb in (('ink', (236, 233, 225)), ('muted', (182, 178, 200)), ('faint', (147, 143, 173))):
                    line += f"  {nm} {contrast(srgb_lum(rgb), Lc.max()):.2f}:1"
                line += f"\n   margins: lum p50 {np.percentile(Lm, 50):.4f} p99 {np.percentile(Lm, 99):.3f} max {Lm.max():.3f}"
        print(line, flush=True)

    if a.montage and tiles:
        tw, th = 720, 450
        cols = 2 if len(tiles) > 1 else 1
        rows = (len(tiles) + cols - 1) // cols
        from PIL import ImageDraw
        sheet = Image.new('RGB', (cols * tw, rows * th), (0, 0, 0))
        for k, (name, im) in enumerate(tiles):
            t = im.resize((tw, th), Image.LANCZOS)
            ImageDraw.Draw(t).text((10, 8), name, fill=(255, 255, 255))
            sheet.paste(t, ((k % cols) * tw, (k // cols) * th))
        sheet.save(os.path.join(a.out, 'montage' + (f'-{a.suffix}' if a.suffix else '') + '.png'))


if __name__ == '__main__':
    main()
