"""Paint timed discussion cards. All media paths are private worker scratch files."""
import json
import os
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

CANVAS = (720, 1280)
WIDTH, PAD, LINE = 634, 32, 39
WHITE, INK, MUTED, ORANGE = "#ffffff", "#242327", "#626674", "#efab61"


def font(size, bold=False):
    suffix = "Bold" if bold else "Regular"
    candidates = ["/usr/share/fonts/truetype/noto/NotoSans-"+suffix+".ttf",
                  "/usr/share/fonts/truetype/dejavu/DejaVuSans"+("-Bold" if bold else "")+".ttf",
                  os.path.join(os.environ.get("SystemRoot", "C:/Windows"), "Fonts", "arialbd.ttf" if bold else "arial.ttf")]
    return ImageFont.truetype(next(p for p in candidates if Path(p).is_file()), size)


BODY, AUTHOR, META = font(28), font(24, True), font(21)
measure = ImageDraw.Draw(Image.new("L", (1, 1)))


def wrapped(text):
    lines, current = [], ""
    for word in text.split():
        candidate = (current+word).strip()
        if current and measure.textlength(candidate, font=BODY) > WIDTH-2*PAD:
            lines.append(current)
            current = ""
        if measure.textlength(word, font=BODY) <= WIDTH-2*PAD:
            current += word + " "
        else:
            for char in word:
                if measure.textlength(current+char, font=BODY) > WIDTH-2*PAD:
                    lines.append(current.rstrip())
                    current = ""
                current += char
            current += " "
    if current.strip():
        lines.append(current.strip())
    return lines


def pages(cues):
    page = None
    for cue in cues:
        content = (page["text"]+" "+cue["text"]) if page else cue["text"]
        if page and (page["block"] != cue["block"] or len(wrapped(content)) > 7):
            yield page
            page = None
        if page is None:
            page = dict(block=cue["block"], text=cue["text"], start=cue["start"])
        else:
            page["text"] = content
    if page:
        yield page


def card(page, meta, platform, framed):
    lines = wrapped(page["text"])
    top = 123 if framed else 98
    height = top + LINE*len(lines) + 62
    im = Image.new("RGBA", (WIDTH, height))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((1,1,WIDTH-2,height-2), radius=22, fill="#fff5e9" if framed else WHITE,
                        outline=ORANGE if framed else "#e5e6e8", width=5 if framed else 2)
    offset = 27 if framed else 0
    if framed:
        d.text((PAD,8), platform, font=META, fill="#864712")
        d.rounded_rectangle((12,39,WIDTH-13,height-13),radius=14,fill=WHITE)
    index=page["block"]
    label=meta.get("label") or ("Chủ đề" if not index else "Bình luận "+str(index))
    name=str(meta.get("author") or label).strip()[:34]
    d.ellipse((PAD,22+offset,PAD+51,73+offset),fill="#eee6db" if framed else "#e4eaf5")
    d.text((PAD+25,47+offset),name[:1].upper(),font=AUTHOR,fill=INK,anchor="mm")
    d.text((PAD+66,16+offset),name,font=AUTHOR,fill=INK)
    d.text((PAD+66,50+offset),label if meta.get("author") else platform,font=META,fill=MUTED)
    for i,line in enumerate(lines):
        d.text((PAD,top+i*LINE),line,font=BODY,fill=INK)
    y=height-38
    d.line((PAD,y-9,WIDTH-PAD,y-9),fill="#e8e8eb")
    score=meta.get("score")
    footer=("Điểm " if platform=="Reddit" else "Lượt thích ") + str(score) if isinstance(score,int) else label
    d.text((PAD,y-5),footer,font=META,fill=MUTED)
    return im


def cat(reaction=None):
    im=Image.new("RGBA",(215,195))
    d=ImageDraw.Draw(im)
    d.polygon([(22,94),(17,9),(80,42),(141,43),(204,7),(192,101)],fill="#6b5449")
    d.polygon([(33,58),(29,26),(67,48)],fill="#eba599")
    d.polygon([(154,48),(190,25),(183,63)],fill="#eba599")
    d.ellipse((19,38,195,188),fill="#e6d6c7",outline="#6b5449",width=5)
    for x in (76,142):
        d.ellipse((x-6,99,x+5,113),fill=INK)
    d.polygon([(101,121),(116,121),(109,129)],fill="#976663")
    for x,side in [(50,-1),(167,1)]:
        for y in (128,139):
            d.line((x,y,x+side*37,y-5),fill="#6b5449",width=3)
    if reaction:
        d.ellipse((42,81,170,143),fill="#e6d6c7")
        for x in (75,140):
            if reaction=="laugh":
                d.arc((x-13,96,x+13,120),185,350,fill=INK,width=5)
                d.ellipse((x+10,114,x+18,126),fill="#54b8e5")
            else:
                d.ellipse((x-12,94,x+12,120),fill="white",outline=INK,width=3)
                d.ellipse((x-3,102,x+4,112),fill=INK)
        d.ellipse((92,121,123,147 if reaction=="laugh" else 154),fill="#723d42")
        if reaction=="laugh": d.arc((93,127,122,148),0,180,fill="#f19298",width=6)
    return im


def full_screen(index):
    src=Path(f"thread-screen-{index}")
    if not src.is_file(): return None
    with Image.open(src) as raw:
        if raw.width*raw.height > 9_000_000: raise ValueError("Screenshot too large")
        img=raw.convert("RGBA")
    focus=Path(str(src)+".focus.json")
    detail=None
    if focus.is_file():
        box=json.loads(focus.read_text())
        if len(box)==4 and 0<=box[0]<box[2]<=img.width and 0<=box[1]<box[3]<=img.height:
            detail=img.crop(tuple(box))
    img.thumbnail((665,1030),Image.Resampling.LANCZOS)
    if img.height<1030 and img.width<665:
        scale=min(665/img.width,1030/img.height)
        img=img.resize((round(img.width*scale),round(img.height*scale)),Image.Resampling.LANCZOS)
    if detail:
        detail.thumbnail((665,260),Image.Resampling.LANCZOS)
        combined=Image.new("RGBA",(665,img.height+14+detail.height))
        combined.alpha_composite(img,((665-img.width)//2,0))
        combined.alpha_composite(detail,((665-detail.width)//2,img.height+14))
        combined.thumbnail((665,1050),Image.Resampling.LANCZOS)
        return combined
    return img


def main():
    job=json.load(sys.stdin)
    framed=job["layout"]=="framed"
    panels=list(pages(job["cues"]))
    sticker = None
    if framed:
        sticker=Image.open("sticker.png").convert("RGBA") if Path("sticker.png").is_file() else cat()
        sticker.thumbnail((284,254),Image.Resampling.LANCZOS)
    manifest=["ffconcat version 1.0"]
    previous=None
    for i,page in enumerate(panels):
        scene=Image.new("RGBA",CANVAS)
        index=page["block"]
        meta=dict(job["meta"][index])
        if index==job.get("outro"): meta.update(label="Lời kết",author=job.get("brand") or "Lời kết")
        im=full_screen(index)
        original=im is not None
        if not original: im=card(page,meta,job["platform"] if index!=job.get("outro") else "Lời kết",framed)
        if framed and not original:
            if previous is not None:
                ghost=previous.copy()
                ghost.thumbnail((510,210))
                ghost.putalpha(ghost.getchannel("A").point(lambda a:a//2))
                scene.alpha_composite(ghost,((CANVAS[0]-ghost.width)//2,522-im.height//2))
            previous=im
            im=im.rotate(1.5 if page["block"]%2 else -1.5, Image.Resampling.BICUBIC,expand=True)
            scene.alpha_composite(sticker,((CANVAS[0]-sticker.width)//2,1170-sticker.height))
        scene.alpha_composite(im,((CANVAS[0]-im.width)//2,(CANVAS[1]-im.height)//2))
        if original and job.get("brand"):
            d=ImageDraw.Draw(scene)
            label=str(job["brand"])[:40]
            y=(CANVAS[1]+im.height)//2+14
            w=min(680,round(d.textlength(label,font=META))+28)
            d.rounded_rectangle(((720-w)//2,y,(720+w)//2,y+35),radius=12,fill=(18,22,27,212))
            d.text((360,y+17),label,font=META,anchor="mm",fill=WHITE)
        filename=f"card-{i}.png"
        scene.save(filename, compress_level=2)
        start=page["start"] if i else 0
        end=panels[i+1]["start"] if i+1<len(panels) else job["cues"][-1]["end"]
        beat=next((b for b in job.get("beats",[]) if b["block"]==index and start<b["at"]<end-.1),None)
        if beat:
            at=beat["at"]
            manifest.extend([f"file {filename}",f"duration {at-start:.5f}"])
            reaction=cat(beat["type"])
            scene.alpha_composite(reaction,(460,995))
            filename=f"reaction-{i}.png"
            scene.save(filename,compress_level=2)
            start=at
        manifest.extend([f"file {filename}",f"duration {end-start:.5f}"])
    manifest.append(f"file {filename}")
    Path("cards.ffconcat").write_text("\n".join(manifest)+"\n",encoding="ascii")


if __name__=="__main__":
    main()
