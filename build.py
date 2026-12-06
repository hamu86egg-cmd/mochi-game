import pathlib
root = pathlib.Path(__file__).parent
head = (root / 'src/head.html').read_text()
js = '\n'.join((root / f'src/{n}.js').read_text() for n in ['data', 'textures', 'audio', 'render', 'mochi', 'breakage', 'game'])
out = head + '<script>\n' + js + '\n</script>\n</body>\n</html>\n'
(root / 'index.html').write_text(out)
print(len(out))
