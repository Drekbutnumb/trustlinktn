import sys
from PIL import Image, ImageDraw
d, first, last, out = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
cols = 7; tw = 170
ims = []
for n in range(first, last + 1):
    im = Image.open(f"{d}/p{n:03d}.png").convert("RGB")
    th = int(im.height * tw / im.width)
    im = im.resize((tw, th))
    ImageDraw.Draw(im).text((4, 2), str(n), fill=(200, 0, 0))
    ims.append(im)
rows = (len(ims) + cols - 1) // cols
th = ims[0].height
sheet = Image.new("RGB", (cols * (tw + 6), rows * (th + 6)), (80, 80, 80))
for i, im in enumerate(ims):
    sheet.paste(im, ((i % cols) * (tw + 6), (i // cols) * (th + 6)))
sheet.save(out)
