from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
root = Path(__file__).resolve().parents[1]
im = Image.new('RGB', (1000, 800), '#F7F4EC')
d = ImageDraw.Draw(im)
green = '#245C49'
font = '/System/Library/Fonts/Supplemental/Songti.ttc'
def text(x, y, value, size, color=green):
    d.text((x,y), value, font=ImageFont.truetype(font,size), fill=color)
d.rounded_rectangle((65,68,111,114), radius=14, fill=green)
text(75,72,'记',27,'#FFFFFF')
text(129,72,'与君记账',31)
text(65,196,'说一句',85)
text(65,300,'记好每一笔',85)
d.line((70,450,180,450),fill='#CF9B69',width=5)
text(67,486,'轻松记录 · 心中有数',32,'#718077')
d.ellipse((660,180,955,475),fill='#E6EBDF')
d.rounded_rectangle((752,219,816,344),radius=32,fill=green)
d.arc((729,263,840,377),0,180,fill=green,width=8)
d.line((784,378,784,401),fill=green,width=8)
d.rounded_rectangle((754,397,815,405),radius=4,fill=green)
d.rounded_rectangle((632,440,945,590),radius=23,fill='#E6DECF')
d.rounded_rectangle((625,430,938,580),radius=23,fill='white')
d.ellipse((648,459,700,511),fill='#F1E0CF')
text(659,464,'食',26,'#B37E50')
text(719,456,'餐饮',30)
text(719,504,'−120.00',33)
text(67,697,'让日常的每一笔，都有迹可循。',25,'#859087')
im.save(root/'miniprogram/assets/share-cover.png',optimize=True)
