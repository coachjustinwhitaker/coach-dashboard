# Ball warm-up, one lane: V=1 dribble and pass across, V=2 dribble, pass, give-and-go lay-off. Older symbol sheets are drawn first. Older symbol sheets are drawn first.
import os; HERE=os.path.dirname(os.path.abspath(__file__)); os.chdir(HERE)
# Diagram house style, flattened. Run with python3; needs playwright (chromium).
import math
NAVY='#313D5A'; LINE='#2B3440'; GRASS='#E4F4DE'; ZONE='#C3E6B9'; RED='#D93A2B'; BLUE='#2463C4'; YEL='#F2B705'; KEEP='#1F9D55'; CONE='#E8743B'
def red(x,y,t=''): return f'<circle cx="{x}" cy="{y}" r="15" fill="{RED}" stroke="#fff" stroke-width="2"/>'+(f'<text x="{x}" y="{y+5}" font-size="14" font-weight="700" fill="#fff" text-anchor="middle">{t}</text>' if t else '')
def blue(x,y,t=''): return f'<polygon points="{x},{y-17} {x+16},{y+12} {x-16},{y+12}" fill="{BLUE}" stroke="#fff" stroke-width="2"/>'+(f'<text x="{x}" y="{y+8}" font-size="12" font-weight="700" fill="#fff" text-anchor="middle">{t}</text>' if t else '')
def neut(x,y): return f'<rect x="{x-13}" y="{y-13}" width="26" height="26" rx="4" fill="{YEL}" stroke="#fff" stroke-width="2"/>'
def keeper(x,y): return f'<circle cx="{x}" cy="{y}" r="15" fill="{KEEP}" stroke="#fff" stroke-width="2"/><text x="{x}" y="{y+5}" font-size="13" font-weight="700" fill="#fff" text-anchor="middle">GK</text>'
def coach(x,y): return f'<rect x="{x-14}" y="{y-14}" width="28" height="28" rx="6" fill="{NAVY}"/><text x="{x}" y="{y+5}" font-size="14" font-weight="700" fill="#fff" text-anchor="middle">C</text>'
def ball(x,y): return f'<circle cx="{x}" cy="{y}" r="6" fill="#fff" stroke="{LINE}" stroke-width="2"/>'
def cone(x,y): return f'<polygon points="{x-7},{y+5} {x+7},{y+5} {x+3},{y-6} {x-3},{y-6}" fill="{CONE}"/>'
def head(x1,y1,x2,y2,c):
    a=math.atan2(y2-y1,x2-x1); s=12
    p1=(x2-s*math.cos(a-0.45),y2-s*math.sin(a-0.45)); p2=(x2-s*math.cos(a+0.45),y2-s*math.sin(a+0.45))
    return f'<polygon points="{x2},{y2} {p1[0]:.1f},{p1[1]:.1f} {p2[0]:.1f},{p2[1]:.1f}" fill="{c}"/>'
def short(x1,y1,x2,y2,d=20):
    L=math.hypot(x2-x1,y2-y1); return x1+(x2-x1)*d/L,y1+(y2-y1)*d/L,x2-(x2-x1)*d/L,y2-(y2-y1)*d/L
def pas(x1,y1,x2,y2): x1,y1,x2,y2=short(x1,y1,x2,y2); return f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{LINE}" stroke-width="3"/>'+head(x1,y1,x2,y2,LINE)
def run(x1,y1,x2,y2): x1,y1,x2,y2=short(x1,y1,x2,y2); return f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{LINE}" stroke-width="3" stroke-dasharray="9 7"/>'+head(x1,y1,x2,y2,LINE)
def drib(x1,y1,x2,y2):
    x1,y1,x2,y2=short(x1,y1,x2,y2); L=math.hypot(x2-x1,y2-y1); a=math.atan2(y2-y1,x2-x1); pts=[]
    n=int(L/3)
    for i in range(n+1):
        t=i/n*(L-14); w=6*math.sin(t/7)
        pts.append(f'{x1+t*math.cos(a)-w*math.sin(a):.1f},{y1+t*math.sin(a)+w*math.cos(a):.1f}')
    return f'<polyline points="{" ".join(pts)}" fill="none" stroke="{LINE}" stroke-width="3"/>'+head(x1,y1,x2,y2,LINE)
def shot(x1,y1,x2,y2):
    x1,y1,x2,y2=short(x1,y1,x2,y2); a=math.atan2(y2-y1,x2-x1); ox,oy=-3*math.sin(a),3*math.cos(a)
    return f'<line x1="{x1+ox}" y1="{y1+oy}" x2="{x2+ox}" y2="{y2+oy}" stroke="{RED}" stroke-width="3"/><line x1="{x1-ox}" y1="{y1-oy}" x2="{x2-ox}" y2="{y2-oy}" stroke="{RED}" stroke-width="3"/>'+head(x1,y1,x2,y2,RED)
def goal(x,y,w,up=True):
    d=-14 if up else 14
    return f'<rect x="{x-w/2}" y="{min(y,y+d)}" width="{w}" height="14" fill="#fff" stroke="{LINE}" stroke-width="2.5"/>'
def minigoal(x,y,w=40,up=True): d=-9 if up else 9; return f'<rect x="{x-w/2}" y="{min(y,y+d)}" width="{w}" height="9" fill="#fff" stroke="{LINE}" stroke-width="2"/>'
def text(x,y,t,size=15,anchor='middle',w=600,c=LINE): return f'<text x="{x}" y="{y}" font-size="{size}" font-weight="{w}" fill="{c}" text-anchor="{anchor}">{t}</text>'
def svg(w,h,body): return f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" font-family="Inter,Arial,sans-serif"><rect width="{w}" height="{h}" fill="#fff"/>{body}</svg>'


def gk(x,y,team='blue'):
    return (blue(x,y) if team=='blue' else red(x,y))+f'<text x="{x}" y="{y+(7 if team=="blue" else 5)}" font-size="10" font-weight="800" fill="#fff" text-anchor="middle">GK</text>'
def pole(x,y): return f'<circle cx="{x}" cy="{y}" r="5" fill="{YEL}" stroke="{LINE}" stroke-width="2"/>'
def netgoal(x,y,w,depth=16,up=True):
    d=-depth if up else depth; y2=y+d; top=min(y,y2)
    lines=''.join(f'<line x1="{x-w/2+i}" y1="{top}" x2="{x-w/2+i}" y2="{top+depth}" stroke="#9AA5AE" stroke-width="1"/>' for i in range(6,int(w),6))
    lines+=''.join(f'<line x1="{x-w/2}" y1="{top+j}" x2="{x+w/2}" y2="{top+j}" stroke="#9AA5AE" stroke-width="1"/>' for j in range(5,depth,5))
    back=f'<line x1="{x-w/2}" y1="{y2}" x2="{x+w/2}" y2="{y2}" stroke="#9AA5AE" stroke-width="1.5"/>'
    posts=f'<line x1="{x-w/2}" y1="{y}" x2="{x+w/2}" y2="{y}" stroke="{LINE}" stroke-width="4" stroke-linecap="round"/><line x1="{x-w/2}" y1="{y}" x2="{x-w/2}" y2="{y2}" stroke="{LINE}" stroke-width="2"/><line x1="{x+w/2}" y1="{y}" x2="{x+w/2}" y2="{y2}" stroke="{LINE}" stroke-width="2"/>'
    return f'<rect x="{x-w/2}" y="{top}" width="{w}" height="{depth}" fill="#fff"/>'+lines+back+posts
def num(x,y,n): return f'<circle cx="{x}" cy="{y}" r="10" fill="#fff" stroke="{LINE}" stroke-width="1.5"/><text x="{x}" y="{y+4}" font-size="11" font-weight="700" fill="{LINE}" text-anchor="middle">{n}</text>'
def mid(a,b,off=0,dx=0,dy=0): return ((a[0]+b[0])/2+dx,(a[1]+b[1])/2+dy)

# ---- legend v2
W2,H2=900,600
L=[text(40,50,'Diagram style: symbols',22,'start',700,NAVY)]
rows=[('Us: the team being coached',blue(70,100)),('Opponent',red(70,150)),('Neutral or bumper',neut(70,200)),('Goalkeeper: team shape and color, GK inside',gk(55,250,'blue')+gk(95,250,'red')),('Coach',coach(70,300)),('Ball',ball(70,350)),('Cone',cone(70,400)),('Pole (or gate: two poles)',pole(60,450)+pole(84,450)),('Number when order matters',blue(55,502,'1')+red(95,500,'2'))]
for i,(t,s) in enumerate(rows): L+= [s,text(140,105+50*i,t,15,'start',500)]
cx=520
L.append(text(cx,50,'Movement',22,'start',700,NAVY))
for i,(t,f) in enumerate([('Pass',pas),('Run without the ball',run),('Dribble',drib),('Shot',shot)]):
    y=100+55*i; L+= [f(cx-10,y,cx+150,y),text(cx+170,y+5,t,15,'start',500)]
L+= [num(cx+10,325,'1'),text(cx+35,330,'Pass order, on the line',15,'start',500),
     f'<rect x="{cx}" y="355" width="70" height="40" fill="{GRASS}" stroke="{LINE}" stroke-width="2"/>',text(cx+90,380,'Playing area',15,'start',500),
     f'<rect x="{cx}" y="410" width="70" height="40" fill="{ZONE}" stroke="{LINE}" stroke-width="2"/>',text(cx+90,435,'Zone',15,'start',500),
     netgoal(cx+35,500,70,16,True),text(cx+90,495,'Goal (net behind the line)',15,'start',500),
     netgoal(cx+35,545,40,10,True),text(cx+90,542,'Mini-goal',15,'start',500)]
L.append(text(40,580,'Attacking up the page. Sizes in yards on the edge. No pitch lines when an activity can be done anywhere.',14,'start',500,'#4C606A'))
open('legend2.svg','w').write(svg(W2,H2,''.join(L)))

# ---- passing squares
S=190
def square(ox,oy,title,body):
    TL,TR,BR,BL=(ox,oy),(ox+S,oy),(ox+S,oy+S),(ox,oy+S)
    out=[f'<rect x="{ox-35}" y="{oy-35}" width="{S+70}" height="{S+70}" rx="14" fill="{GRASS}"/>']
    out+= [cone(*p) for p in (TL,TR,BR,BL)]
    out+= body(TL,TR,BR,BL)
    out+= [text(ox+S/2,oy+S+68,title,17,w=700,c=NAVY)]
    return ''.join(out)
def players(TL,TR,BR,BL):
    o=[blue(TL[0]-34,TL[1]-6)]  # next player waiting
    for p in (TL,TR,BR,BL): o.append(blue(p[0],p[1]))
    o.append(ball(TL[0]+16,TL[1]+12))
    return o
def v1(TL,TR,BR,BL):
    o=players(TL,TR,BR,BL)
    o+= [pas(*TL,*TR),num(*mid(TL,TR,dy=-16),'1'),pas(*TR,*BR),num(*mid(TR,BR,dx=16),'2'),pas(*BR,*BL),num(*mid(BR,BL,dy=16),'3'),pas(*BL,*TL),num(*mid(BL,TL,dx=-16),'4')]
    return o
def v4(TL,TR,BR,BL):
    o=players(TL,TR,BR,BL)
    o+= [pas(*TL,*TR),num(*mid(TL,TR,dy=-16),'1'),pas(*TR,*BL),num(TR[0]-60,TR[1]+52,'2'),pas(*BL,*BR),num(*mid(BL,BR,dy=16),'3'),pas(*BR,*TL),num(BR[0]-60,BR[1]-52,'4')]
    return o
def ghost(x,y): return f'<polygon points="{x},{y-17} {x+16},{y+12} {x-16},{y+12}" fill="none" stroke="{BLUE}" stroke-width="2" stroke-dasharray="4 3"/>'
def v2(TL,TR,BR,BL):
    o=players(TL,TR,BR,BL); R=(TR[0],TR[1]+95)
    o+= [pas(*TL,*TR),num(*mid(TL,TR,dy=-16),'1'),
         pas(TR[0],TR[1]+4,TL[0]+30,TL[1]+18),num(TL[0]+95,TL[1]+28,'2'),
         run(*TR,*R),
         pas(TL[0]+10,TL[1]+14,*BR),num(TL[0]+70,TL[1]+95,'3'),
         pas(*BR,R[0],R[1]+6),num(BR[0]+16,BR[1]-48,'4'),
         pas(*R,*BL),num(R[0]-70,R[1]+40,'5'),ghost(*R)]
    return o
def ghost(x,y): return f'<polygon points="{x},{y-17} {x+16},{y+12} {x-16},{y+12}" fill="none" stroke="{BLUE}" stroke-width="2" stroke-dasharray="4 3"/>'
def v3(TL,TR,BR,BL):
    o=players(TL,TR,BR,BL)
    def side(a,b,n,out):
        ox,oy=out  # outward unit vector
        ix,iy=-ox,-oy
        s0=(a[0]+ix*32,a[1]+iy*32)
        m=(a[0]+(b[0]-a[0])*0.62+ix*32,a[1]+(b[1]-a[1])*0.62+iy*32)
        return [pas(*a,*b),num(*mid(a,b,dx=ox*16,dy=oy*16),n),run(*s0,*m),pas(*b,*m)]
    o+= side(TL,TR,'1',(0,-1))+side(TR,BR,'2',(1,0))+side(BR,BL,'3',(0,1))+side(BL,TL,'4',(-1,0))
    return o

from playwright.sync_api import sync_playwright
names=[('1 · Back foot',v1),('2 · 3rd man',v2),('3 · 1-2 combo',v3),('4 · Diagonal',v4)]
files=[]
for i,(t,f) in enumerate(names,1):
    body=square(130,90,t,f)
    open(f'sq{i}.svg','w').write(svg(450,420,body)); files.append(f'sq{i}')
# equipment options
GREY='#6B7680'
def poleA(x,y): return f'<circle cx="{x}" cy="{y}" r="6" fill="{NAVY}" stroke="#fff" stroke-width="2"/>'
def poleC(x,y): return f'<line x1="{x}" y1="{y-16}" x2="{x}" y2="{y+10}" stroke="{NAVY}" stroke-width="3.5" stroke-linecap="round"/><ellipse cx="{x}" cy="{y+11}" rx="7" ry="3" fill="{NAVY}"/>'
def mannA(x,y): return f'<rect x="{x-17}" y="{y-7}" width="34" height="14" rx="7" fill="{GREY}"/><circle cx="{x}" cy="{y}" r="6" fill="#8E99A3" stroke="#fff" stroke-width="1.5"/>'
def mannB(x,y): return f'<circle cx="{x}" cy="{y-15}" r="5" fill="{GREY}"/><path d="M{x-9},{y-8} h18 l-3,16 h-12 z" fill="{GREY}"/><line x1="{x}" y1="{y+8}" x2="{x}" y2="{y+16}" stroke="{GREY}" stroke-width="3"/><ellipse cx="{x}" cy="{y+17}" rx="8" ry="2.5" fill="{GREY}"/>'
B=[text(40,45,'Poles: pick one',20,'start',700,NAVY)]
for i,(lab,fn) in enumerate([('A · Navy dot',poleA),('B · Yellow dot (current)',pole),('C · Side-view pole',poleC)]):
    x=80+i*270; B+= [fn(x,100),fn(x+30,100),text(x+60,105,lab,15,'start',500)]
B+= [text(40,175,'Gate: two poles',14,'start',500,'#4C606A')]
B.append(text(40,235,'Mannequins: pick one',20,'start',700,NAVY))
for i,(lab,fn) in enumerate([('A · Top view (shoulders and head)',mannA),('B · Side view',mannB)]):
    x=80+i*400; B+= [fn(x,295),fn(x+44,295),fn(x+88,295),text(x+120,300,lab,15,'start',500)]
B.append(text(40,370,'Grey so they never read as a player. A wall is mannequins side by side.',14,'start',500,'#4C606A'))
open('equip.svg','w').write(svg(900,400,''.join(B)))

def v3new(TL,TR,BR,BL):
    o=players(TL,TR,BR,BL)
    k=16
    Mt=((TL[0]+TR[0])/2,TL[1]+k); Mr=(TR[0]-k,(TR[1]+BR[1])/2); Mb=((BR[0]+BL[0])/2,BR[1]-k)
    o+= [ghost(*Mt),ghost(*Mr),ghost(*Mb)]
    o+= [pas(*TL,*TR),num(*mid(TL,TR,dy=-18),'1'),
         run(TL[0]+6,TL[1]+k,Mt[0],Mt[1]),
         pas(TR[0],TR[1]+6,Mt[0]+4,Mt[1]+4),num(*mid(TR,Mt,dy=26),'2'),
         run(TR[0]-k,TR[1]+8,*Mr),
         pas(*Mt,*Mr),num(*mid(Mt,Mr,dx=-20,dy=18),'3'),
         pas(*Mr,*BR),num(Mr[0]+30,Mr[1]+50,'4'),
         pas(BR[0]-6,BR[1],Mr[0]-6,Mr[1]+6),num(Mr[0]-30,Mr[1]+52,'5'),
         run(BR[0]-8,BR[1]-k,*Mb),
         pas(*Mr,*Mb),num(*mid(Mr,Mb,dx=-20,dy=-16),'6')]
    return o
body=square(130,90,'3 · 1-2 combo',v3new)
body+=text(225,398,'Repeat on the next two sides.',13,w=500,c='#4C606A')
open('sq3b.svg','w').write(svg(450,430,body))

# new symbols
def hatch(x,y,w,h):
    lines=''.join(f'<line x1="{x+i}" y1="{y}" x2="{x+i-h}" y2="{y+h}" stroke="{RED}" stroke-width="1.5" opacity=".55"/>' for i in range(8,int(w+h),10))
    return f'<clipPath id="c{x}{y}"><rect x="{x}" y="{y}" width="{w}" height="{h}"/></clipPath><rect x="{x}" y="{y}" width="{w}" height="{h}" fill="#FBE6E3" stroke="{RED}" stroke-width="2" stroke-dasharray="6 4"/><g clip-path="url(#c{x}{y})">{lines}</g>'
def server(x,y): return f'<rect x="{x-14}" y="{y-14}" width="28" height="28" rx="6" fill="#fff" stroke="{NAVY}" stroke-width="2.5"/><text x="{x}" y="{y+5}" font-size="14" font-weight="700" fill="{NAVY}" text-anchor="middle">S</text>'
def balls(x,y): return ''.join(ball(x+dx,y+dy) for dx,dy in [(-8,4),(4,4),(16,4),(-2,-7),(10,-7)])
def ladder(x,y,w=34,h=120,r=8):
    o=f'<line x1="{x}" y1="{y}" x2="{x}" y2="{y+h}" stroke="{NAVY}" stroke-width="2.5"/><line x1="{x+w}" y1="{y}" x2="{x+w}" y2="{y+h}" stroke="{NAVY}" stroke-width="2.5"/>'
    return o+''.join(f'<line x1="{x}" y1="{y+i*h/r}" x2="{x+w}" y2="{y+i*h/r}" stroke="{YEL}" stroke-width="3"/>' for i in range(r+1))
def posblue(x,y,t): return f'<polygon points="{x},{y-19} {x+18},{y+13} {x-18},{y+13}" fill="{BLUE}" stroke="#fff" stroke-width="2"/><text x="{x}" y="{y+8}" font-size="{11 if len(t)>1 else 12}" font-weight="800" fill="#fff" text-anchor="middle">{t}</text>'
def posred(x,y,t): return f'<circle cx="{x}" cy="{y}" r="16" fill="{RED}" stroke="#fff" stroke-width="2"/><text x="{x}" y="{y+5}" font-size="12" font-weight="800" fill="#fff" text-anchor="middle">{t}</text>'
N=[text(40,45,'New symbols',22,'start',700,NAVY)]
N+=[hatch(40,80,90,50),text(150,110,'No-go zone',15,'start',500)]
N+=[server(70,175),text(150,180,'Server (coach stays a filled C)',15,'start',500),coach(110,175)]
N+=[balls(70,230),text(150,235,'Ball supply',15,'start',500)]
N+=[posblue(60,290,'6')+posblue(100,290,'CB')+posred(140,290,'9'),text(175,295,'Position labels for positional work',15,'start',500)]
N+=[ladder(480,80),text(530,145,'Ladder',15,'start',500)]
# pitch line example
N+=[f'<rect x="480" y="230" width="380" height="120" fill="{GRASS}" stroke="{LINE}" stroke-width="2"/>',
    f'<line x1="480" y1="290" x2="860" y2="290" stroke="#fff" stroke-width="3"/>',
    f'<rect x="590" y="233" width="160" height="38" fill="none" stroke="#fff" stroke-width="3"/>',
    text(670,370,'Pitch lines in white, only when the activity is tied to a spot',14,w=500,c='#4C606A')]
open('newsym.svg','w').write(svg(900,400,''.join(N)))
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(device_scale_factor=1200/450); pg.set_viewport_size({'width':450,'height':430}); pg.goto('file://'+HERE+'/sq3b.svg'); pg.screenshot(path='./sq3b.png')
    pg2=b.new_page(device_scale_factor=1.333); pg2.set_viewport_size({'width':900,'height':400}); pg2.goto('file://'+HERE+'/newsym.svg'); pg2.screenshot(path='./newsym.png'); b.close()

import re as _re
_pas,_run=pas,run
def thin(svgtxt): return svgtxt.replace('stroke-width="3"','stroke-width="2.2"')
def head(x1,y1,x2,y2,c):
    a=math.atan2(y2-y1,x2-x1); s=9
    p1=(x2-s*math.cos(a-0.45),y2-s*math.sin(a-0.45)); p2=(x2-s*math.cos(a+0.45),y2-s*math.sin(a+0.45))
    return f'<polygon points="{x2},{y2} {p1[0]:.1f},{p1[1]:.1f} {p2[0]:.1f},{p2[1]:.1f}" fill="{c}"/>'
def pas(*a): return thin(_pas(*a))
def run(*a): return thin(_run(*a)).replace('stroke-dasharray="9 7"','stroke-dasharray="7 5"')
def square(ox,oy,title,body):
    TL,TR,BR,BL=(ox,oy),(ox+S,oy),(ox+S,oy+S),(ox,oy+S)
    out=[f'<rect x="{ox-46}" y="{oy-46}" width="{S+92}" height="{S+92}" rx="14" fill="{GRASS}"/>']
    out+= [cone(TL[0]-20,TL[1]+22), cone(TR[0]+20,TR[1]+22), cone(BR[0]+20,BR[1]+22), cone(BL[0]-20,BL[1]+22)]
    out+= body(TL,TR,BR,BL)
    out+= [text(ox+S/2,oy+S+76,title,17,w=700,c=NAVY)]
    return ''.join(out)
def short(x1,y1,x2,y2,d=27):
    L=math.hypot(x2-x1,y2-y1); return x1+(x2-x1)*d/L,y1+(y2-y1)*d/L,x2-(x2-x1)*d/L,y2-(y2-y1)*d/L
def clean(TL,TR,BR,BL):
    o=players(TL,TR,BR,BL)
    C=[TL,TR,BR,BL]
    def P(i,t,off):
        a,b=C[i],C[(i+1)%4]; ux,uy=(b[0]-a[0])/S,(b[1]-a[1])/S; nx,ny=-uy,ux
        return (a[0]+ux*t*S+nx*off, a[1]+uy*t*S+ny*off)
    G=[P(i,0.5,0) for i in range(4)]
    o+= [ghost(*g) for g in G]
    # top: pass 1 just outside, return and run on the line into the runner
    o+= [pas(*P(0,0,-24),*P(0,1,-24)), pas(*P(0,1,0),*G[0]), run(*P(0,0,0),*G[0])]
    for i in (1,2):
        o+= [run(*P(i,0,0),*G[i]), pas(*G[i-1],*G[i]), pas(*P(i,0.5,-6),*P(i,1,-6)), pas(*P(i,1,6),*P(i,0.5,6))]
    o+= [run(*P(3,0,0),*G[3]), pas(*G[2],*G[3]), pas(*G[3],*P(3,1,0))]
    return o

def cone(x,y): return f'<polygon points="{x-4.5},{y+4} {x+4.5},{y+4} {x+1},{y-7} {x-1},{y-7}" fill="{CONE}"/><rect x="{x-6.5}" y="{y+4}" width="13" height="2.2" rx="1" fill="{CONE}"/>'

DK='#B9561F'
def sA(x,y,k=1):  # side view, brim + dome + hole
    return (f'<ellipse cx="{x}" cy="{y+3*k}" rx="{10*k}" ry="{2.4*k}" fill="{CONE}"/>'
            f'<path d="M{x-7.5*k},{y+3*k} L{x-3*k},{y-3.5*k} L{x+3*k},{y-3.5*k} L{x+7.5*k},{y+3*k} Z" fill="{CONE}"/>'
            f'<ellipse cx="{x}" cy="{y-3.5*k}" rx="{3*k}" ry="{1*k}" fill="{DK}"/>')
def sB(x,y,k=1):  # flatter, simple
    return (f'<path d="M{x-10*k},{y+3*k} L{x-4*k},{y-2.5*k} L{x+4*k},{y-2.5*k} L{x+10*k},{y+3*k} Z" fill="{CONE}"/>'
            f'<line x1="{x-10.5*k}" y1="{y+3*k}" x2="{x+10.5*k}" y2="{y+3*k}" stroke="{DK}" stroke-width="{1.4*k}" stroke-linecap="round"/>')
def sC(x,y,k=1):  # top view, ring
    return f'<circle cx="{x}" cy="{y}" r="{7*k}" fill="{CONE}"/><circle cx="{x}" cy="{y}" r="{2.6*k}" fill="#fff"/><circle cx="{x}" cy="{y}" r="{7*k}" fill="none" stroke="{DK}" stroke-width="{0.9*k}"/>'

cone=lambda x,y: sA(x,y,0.7)
def square(ox,oy,title,body):
    TL,TR,BR,BL=(ox,oy),(ox+S,oy),(ox+S,oy+S),(ox,oy+S)
    out=[f'<rect x="{ox-46}" y="{oy-46}" width="{S+92}" height="{S+92}" rx="14" fill="{GRASS}"/>']
    out+= [cone(TL[0]-20,TL[1]+22), cone(TR[0]+20,TR[1]+22), cone(BR[0]+20,BR[1]+22), cone(BL[0]-20,BL[1]+22)]
    out+= body(TL,TR,BR,BL)
    out+= [text(ox+S/2,oy+S+70,'10-12 yds square',13,w=500,c='#4C606A'), text(ox+S/2,oy+S+100,title,17,w=700,c=NAVY)]
    return ''.join(out)

CEN=[0,0]
def lab(a,b,n,t=0.25,off=16,force=None):
    # beside the line, a third of the way from the passer, on the side away from the middle of the square
    (x1,y1),(x2,y2)=a,b; L=math.hypot(x2-x1,y2-y1); dx,dy=(x2-x1)/L,(y2-y1)/L
    px,py=x1+dx*L*t, y1+dy*L*t; nx,ny=dy,-dx
    d=(px-CEN[0])*nx+(py-CEN[1])*ny
    sgn=force if force else (1 if d>1e-3 else -1 if d<-1e-3 else 1)
    return num(px+nx*off*sgn, py+ny*off*sgn, n)
def side(TL,TR,BR,BL):
    C=[TL,TR,BR,BL]
    def P(i,t,off):
        a,b=C[i],C[(i+1)%4]; ux,uy=(b[0]-a[0])/S,(b[1]-a[1])/S; nx,ny=-uy,ux
        return (a[0]+ux*t*S+nx*off, a[1]+uy*t*S+ny*off)
    return P
def nv1(TL,TR,BR,BL):
    CEN[:]=[(TL[0]+BR[0])/2,(TL[1]+BR[1])/2]
    o=players(TL,TR,BR,BL); C=[TL,TR,BR,BL]
    for i in range(4):
        a,b=C[i],C[(i+1)%4]; o+=[pas(*a,*b),lab(a,b,str(i+1))]
    return o
def nv2(TL,TR,BR,BL):
    CEN[:]=[(TL[0]+BR[0])/2,(TL[1]+BR[1])/2]
    o=players(TL,TR,BR,BL); P=side(TL,TR,BR,BL); G=P(1,0.5,0); F=P(0,0.5,0)
    a1,b1=P(0,0,-24),P(0,1,-24)
    o+=[ghost(*F),ghost(*G), pas(*a1,*b1),lab(a1,b1,'1'),
        run(*TL,*F), pas(*TR,*F),lab(TR,F,'2',force=1),
        run(*TR,*G), pas(*F,*BR),lab(F,BR,'3'),
        pas(*BR,*G),lab(BR,G,'4'), pas(*G,*BL),lab(G,BL,'5',t=0.55,force=-1)]
    return o
def nv4(TL,TR,BR,BL):
    CEN[:]=[(TL[0]+BR[0])/2,(TL[1]+BR[1])/2]
    o=players(TL,TR,BR,BL)
    for n,(a,b) in enumerate([(TL,TR),(TR,BL),(BL,BR),(BR,TL)],1): o+=[pas(*a,*b),lab(a,b,str(n))]
    return o
def balls(x,y): return ''.join(ball(x+dx,y+dy) for dx,dy in [(-8,4),(4,4),(16,4),(-2,-7),(10,-7)])
def edge(x,y,t,rot=False):
    return (f'<text x="{x}" y="{y}" font-size="13" font-weight="500" fill="#4C606A" text-anchor="middle"'+(f' transform="rotate(90 {x} {y})"' if rot else '')+f'>{t}</text>')

FIELD='#BFE3B4'
def short(x1,y1,x2,y2,d=27):
    L=math.hypot(x2-x1,y2-y1); d=min(d,L*0.28); return x1+(x2-x1)*d/L,y1+(y2-y1)*d/L,x2-(x2-x1)*d/L,y2-(y2-y1)*d/L
def posb(x,y,t): return f'<polygon points="{x},{y-18} {x+17},{y+12} {x-17},{y+12}" fill="{BLUE}" stroke="#fff" stroke-width="2"/><text x="{x}" y="{y+7}" font-size="{10 if len(t)>1 else 11}" font-weight="800" fill="#fff" text-anchor="middle">{t}</text>'
def wl(x1,y1,x2,y2): return f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="#fff" stroke-width="3"/>'
def wr(x,y,w,h): return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="none" stroke="#fff" stroke-width="3"/>'
def end_of_field(X,Y,k,width_yd,depth_yd,halfway=False):
    """Half field from the goal line to the halfway line, with grass showing past every line."""
    c=X+width_yd*k/2; D=depth_yd*k; W=width_yd*k; m=16
    o=[f'<rect x="{X-m}" y="{Y-30}" width="{W+2*m}" height="{D+30+m+40}" fill="{FIELD}"/>',
       wl(X,Y,X+W,Y), wl(X,Y,X,Y+D+40), wl(X+W,Y,X+W,Y+D+40), wl(X,Y+D,X+W,Y+D),
       wr(c-22*k,Y,44*k,18*k), wr(c-10*k,Y,20*k,6*k),
       f'<circle cx="{c}" cy="{Y+12*k}" r="2.5" fill="#fff"/>',
       f'<path d="M{c-6*k},{Y+18*k} A{10*k},{10*k} 0 0 0 {c+6*k},{Y+18*k}" fill="none" stroke="#fff" stroke-width="3"/>',
       f'<circle cx="{c}" cy="{Y+D}" r="{10*k}" fill="none" stroke="#fff" stroke-width="3"/>',
       f'<circle cx="{c}" cy="{Y+D}" r="2.5" fill="#fff"/>',
       f'<path d="M{X},{Y+k} A{k},{k} 0 0 0 {X+k},{Y}" fill="none" stroke="#fff" stroke-width="2.5"/>',
       f'<path d="M{X+W-k},{Y} A{k},{k} 0 0 0 {X+W},{Y+k}" fill="none" stroke="#fff" stroke-width="2.5"/>',
       netgoal(c,Y,8*k,16,True)]
    return o

SC=0.55  # players 3 yards across at k=5.5 (Dec 12 size rule)
def tri(x,y,t=''):
    a,b=18*SC,14*SC
    return f'<polygon points="{x},{y-a} {x+b+2},{y+b-2} {x-b-2},{y+b-2}" fill="{BLUE}" stroke="#fff" stroke-width="1.5"/>'+(f'<text x="{x}" y="{y+4}" font-size="{7.5 if len(t)>1 else 8.5}" font-weight="800" fill="#fff" text-anchor="middle">{t}</text>' if t else '')
def gkr(x,y): return f'<circle cx="{x}" cy="{y}" r="{15*SC+1}" fill="{RED}" stroke="#fff" stroke-width="1.5"/><text x="{x}" y="{y+3.5}" font-size="8" font-weight="800" fill="#fff" text-anchor="middle">GK</text>'
def ball(x,y): return f'<circle cx="{x}" cy="{y}" r="4" fill="#fff" stroke="{LINE}" stroke-width="1.5"/>'
smallcone=lambda x,y: sA(x,y,0.5)
def short(x1,y1,x2,y2,d=12):
    L=math.hypot(x2-x1,y2-y1); d=min(d,L*0.15); return x1+(x2-x1)*d/L,y1+(y2-y1)*d/L,x2-(x2-x1)*d/L,y2-(y2-y1)*d/L
def head(x1,y1,x2,y2,c):
    a=math.atan2(y2-y1,x2-x1); s=8
    p1=(x2-s*math.cos(a-0.45),y2-s*math.sin(a-0.45)); p2=(x2-s*math.cos(a+0.45),y2-s*math.sin(a+0.45))
    return f'<polygon points="{x2},{y2} {p1[0]:.1f},{p1[1]:.1f} {p2[0]:.1f},{p2[1]:.1f}" fill="{c}"/>'
def drib(x1,y1,x2,y2):
    x1,y1,x2,y2=short(x1,y1,x2,y2); L=math.hypot(x2-x1,y2-y1); a=math.atan2(y2-y1,x2-x1); pts=[]
    n=int(L/2)
    for i in range(n+1):
        t=i/n*(L-6); w=3.5*math.sin(t/2.6)*max(0,min(1,(L-12-t)/6))  # wave tapers into a straight tip so the arrowhead sits on the line
        pts.append(f'{x1+t*math.cos(a)-w*math.sin(a):.1f},{y1+t*math.sin(a)+w*math.cos(a):.1f}')
    return f'<polyline points="{" ".join(pts)}" fill="none" stroke="{LINE}" stroke-width="2"/>'+head(x1,y1,x2,y2,LINE)
def shot(x1,y1,x2,y2):
    x1,y1,x2,y2=short(x1,y1,x2,y2)
    return f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{RED}" stroke-width="2.4"/>'+head(x1,y1,x2,y2,RED)

def rsm(x,y,t=''): return f'<circle cx="{x}" cy="{y}" r="{15*SC+1}" fill="{RED}" stroke="#fff" stroke-width="1.5"/>'

def curve_run(a,c,ctrl):
    # one gentle dashed curve for a long arcing run, arrowhead on the end
    import math as m
    pts=[(((1-t)**2)*a[0]+2*(1-t)*t*ctrl[0]+t*t*c[0], ((1-t)**2)*a[1]+2*(1-t)*t*ctrl[1]+t*t*c[1]) for t in [i/40 for i in range(41)]]
    pts=pts[2:-2]
    d=" ".join(f"{x:.1f},{y:.1f}" for x,y in pts)
    return f'<polyline points="{d}" fill="none" stroke="{LINE}" stroke-width="2.2" stroke-dasharray="7 5"/>'+head(*pts[-2],*pts[-1],LINE)

def curve_pas(a,c,ctrl):
    # solid curved pass (a delivery that bends), arrowhead on the end
    pts=[(((1-t)**2)*a[0]+2*(1-t)*t*ctrl[0]+t*t*c[0], ((1-t)**2)*a[1]+2*(1-t)*t*ctrl[1]+t*t*c[1]) for t in [i/40 for i in range(41)]]
    pts=pts[1:-2]
    d=" ".join(f"{x:.1f},{y:.1f}" for x,y in pts)
    return f'<polyline points="{d}" fill="none" stroke="{LINE}" stroke-width="2.2"/>'+head(*pts[-2],*pts[-1],LINE)

import sys
V=sys.argv[1] if len(sys.argv)>1 else '1'
CW=620; CH=280
SC=(46/(1200/CW))/30
def tri(x,y,face=1,t='',col=BLUE):
    a,b=18*SC,14*SC
    o=f'<polygon points="{x+face*a},{y} {x-face*(b-2)},{y-b-2} {x-face*(b-2)},{y+b+2}" fill="{col}" stroke="#fff" stroke-width="1.5"/>'
    if t: o+=f'<text x="{x-face*2}" y="{y+3.5}" font-size="9" font-weight="800" fill="#fff" text-anchor="middle">{t}</text>'
    return o
def ghost(x,y,face=1):
    a,b=18*SC,14*SC
    return f'<polygon points="{x+face*a},{y} {x-face*(b-2)},{y-b-2} {x-face*(b-2)},{y+b+2}" fill="none" stroke="{BLUE}" stroke-width="1.5" stroke-dasharray="3 2"/>'
def ball2(x,y): return f'<circle cx="{x}" cy="{y}" r="4.5" fill="#fff" stroke="{LINE}" stroke-width="1.5"/>'
def jog(x1,y1,x2,y2):
    x1,y1,x2,y2=short(x1,y1,x2,y2)
    return f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{LINE}" stroke-width="1.6" stroke-dasharray="2 5" stroke-linecap="round"/>'+head(x1,y1,x2,y2,LINE)
def short(x1,y1,x2,y2,d=16):
    L=math.hypot(x2-x1,y2-y1); d=min(d,L*0.25); return x1+(x2-x1)*d/L,y1+(y2-y1)*d/L,x2-(x2-x1)*d/L,y2-(y2-y1)*d/L
def wdrib(x1,y1,x2,y2):
    L=math.hypot(x2-x1,y2-y1); n=int(L/2); pts=[]
    for j in range(n+1):
        t=j/n; w=3*math.sin(t*L/3.2)*min(1,(L-14-t*L)/6) if t*L<L-14 else 0
        pts.append(f'{x1+(x2-x1)*t:.1f},{y1+(y2-y1)*t+w:.1f}')
    return f'<polyline points="{" ".join(pts)}" fill="none" stroke="{LINE}" stroke-width="1.8"/>'+head(x1+(x2-x1)*0.97,y1+(y2-y1)*0.97,x2,y2,LINE)
def numc(x,y,n): return f'<circle cx="{x}" cy="{y}" r="7.5" fill="#fff" stroke="{LINE}" stroke-width="1.3"/><text x="{x}" y="{y+3}" font-size="8.5" font-weight="700" fill="{LINE}" text-anchor="middle">{n}</text>'
def wcurve(a,c,ctrl):
    pts=[(((1-t)**2)*a[0]+2*(1-t)*t*ctrl[0]+t*t*c[0], ((1-t)**2)*a[1]+2*(1-t)*t*ctrl[1]+t*t*c[1]) for t in [i/200 for i in range(201)]]
    out=[]; dist=0
    for i in range(len(pts)):
        if i: dist+=math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1])
        x0,y0=pts[max(i-1,0)]; x1,y1=pts[min(i+1,len(pts)-1)]; L=math.hypot(x1-x0,y1-y0) or 1
        nx,ny=-(y1-y0)/L,(x1-x0)/L; w=3*math.sin(dist/3.2) if i<len(pts)-12 else 0
        out.append(f'{pts[i][0]+nx*w:.1f},{pts[i][1]+ny*w:.1f}')
    return f'<polyline points="{" ".join(out)}" fill="none" stroke="{LINE}" stroke-width="1.8"/>'+head(*pts[-4],*pts[-1],LINE)
def warc(a,ctrl,c,end):
    # one wavy dribble: a curve from a to c round ctrl, then straight on to end, one arrowhead
    pts=[(((1-t)**2)*a[0]+2*(1-t)*t*ctrl[0]+t*t*c[0], ((1-t)**2)*a[1]+2*(1-t)*t*ctrl[1]+t*t*c[1]) for t in [i/160 for i in range(161)]]
    L=math.hypot(end[0]-c[0],end[1]-c[1]); n=int(L/2)
    pts+=[(c[0]+(end[0]-c[0])*j/n, c[1]+(end[1]-c[1])*j/n) for j in range(1,n+1)]
    out=[]; dist=0
    for i in range(len(pts)):
        if i: dist+=math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1])
        x0,y0=pts[max(i-1,0)]; x1,y1=pts[min(i+1,len(pts)-1)]; Ln=math.hypot(x1-x0,y1-y0) or 1
        nx,ny=-(y1-y0)/Ln,(x1-x0)/Ln; w=3*math.sin(dist/3.2) if i<len(pts)-8 else 0
        out.append(f'{pts[i][0]+nx*w:.1f},{pts[i][1]+ny*w:.1f}')
    return f'<polyline points="{" ".join(out)}" fill="none" stroke="{LINE}" stroke-width="1.8"/>'+head(*pts[-4],*pts[-1],LINE)
k=20; X0=130; X1=X0+18*k; XM=(X0+X1)/2; y=136
B=[f'<rect x="20" y="26" width="{CW-40}" height="{CH-52}" rx="16" fill="{GRASS}"/>']
for x in (X0,XM,X1): B.append(sA(x,y+4,0.8))
B += ([tri(X0-22,y,1,'2'), tri(X0-48,y,1), tri(X1+22,y,-1,'1'), tri(X1+48,y,-1)] + ([] if V in ('8',) else [ball2(X0-22+12,y+10)] if V not in ('11','12') else [ball2(X0-22,y-22)]) if V in ('4','8','11','12') else [tri(X0-22,y,1,'1'), tri(X0-48,y,1), tri(X1+22,y,-1,'2'), tri(X1+48,y,-1), ball2(X0-22+12,y+10)] if V in ('3','5') else [tri(X0-22,y,1,'2'), tri(X0-48,y,1), tri(X1+22,y,-1,'1'), tri(X1+48,y,-1), ball2(X0-22+12,y+10)])
if V=='3':
    # Justin's sketch 1: both front players go at once, each on its own straight line either side of the cones.
    yt, yb = y-24, y+24
    B += [ball2(X1+22-12,y+10),
          wdrib(X0-6,yt,XM-10,yt), pas(XM+4,yt,X1+20,yt),
          wdrib(X1+6,yb,XM+10,yb), pas(XM-4,yb,X0-20,yb)]
    cap='Both ends at once'
elif V=='4':
    # Justin's sketch 2: 1 dribbles to the half and passes to 2, gets a quick ball back, lays it off into 2's run.
    # 2 then dribbles to the half and goes the other way.
    G=X0+(XM-X0)*0.45; yb=y+24; R2=(XM-26,y-44)
    B += [ball2(X1+22-12,y+10),
          wdrib(X1+6,yb,XM+10,yb), pas(XM-6,yb,X0-16,yb-6), numc((X0+XM)/2+40,yb+14,'1'),
          run(XM-8,yb-10,G+16,y+4), ghost(G,y,-1),
          pas(X0-4,y-4,G-16,y-4), numc((X0+G)/2-6,y-16,'2'),
          curve_run((X0-28,y-18),R2,((X0+XM)/2-30,y-96)), ghost(*R2,1),
          pas(G+6,y-12,R2[0]-16,R2[1]+4), numc((G+R2[0])/2-14,(y+R2[1])/2-14,'3')]
    cap='Both ends at once: 1 passes, gets it back, lays it off into 2\'s run'
elif V=='5':
    # Juke: both dribble straight at the middle cone, do a move at it (step-over, Cruyff), then both go away to their own right
    # and pass to the far line. 3 to 4 reps going right, then 3 to 4 going left.
    yc=y+2
    B += [ball2(X1+22-12,y+10),
          wdrib(X0+16,yc,XM-34,yc), warc((XM-30,yc+4),(XM-4,yc+46),(XM+34,yc+26),(XM+84,yc+26)),
          pas(XM+96,yc+24,X1+16,y+14),
          wdrib(X1-16,yc,XM+34,yc), warc((XM+30,yc-4),(XM+4,yc-46),(XM-34,yc-26),(XM-84,yc-26)),
          pas(XM-96,yc-24,X0-16,y-14)]
    cap='Both at once: a move at the cone, then away to your right, pass'
elif V=='6':
    # Sketch 4, mirrored: above the cones 1 dribbles to the middle, passes, gets it back, dribbles home. Below, the same from the other end.
    a1, a2, b1, b2 = y-52, y-26, y+26, y+52
    B += [ball2(X1+22-12,y+10),
          wdrib(X1+6,a1,XM+16,a1), pas(XM+4,a1,X0-20,a1), numc((X0+XM)/2,a1-13,'1'),
          pas(X0-20,a2,XM+4,a2), numc((X0+XM)/2,a2+13,'2'), wdrib(XM+16,a2,X1+10,a2),
          wdrib(X0-6,b2,XM-16,b2), pas(XM-4,b2,X1+20,b2), numc((X1+XM)/2,b2+13,'1'),
          pas(X1+20,b1,XM-4,b1), numc((X1+XM)/2,b1-13,'2'), wdrib(XM-16,b1,X0-10,b1)]
    cap='Both ends at once: dribble to the middle, pass, get it back, dribble home'
elif V=='7':
    # Sketch 5: dribble out, round the middle cone, pass back to your own line, run back. The other end does the same.
    yt, yb = y-24, y+24
    B += [ball2(X1+22-12,y+10),
          wdrib(X1+6,yb,XM+16,yb), wcurve((XM+16,yb),(XM+18,yt),(XM-62,y)),
          pas(XM+30,yt,X1+20,yt-4), run(XM+30,yt-22,X1+40,yt-22)]
    cap='Both ends at once: dribble round the middle cone, pass back to your line, run back'
elif V=='8':
    # Sketch 6, one ball: 2 runs to halfway, 1 passes and steps forward, 2 plays it back to face and turns,
    # 1 plays 2 in on the run. Then it goes the other way.
    G1=(XM-36,y); G2=(XM+(X1-XM)*0.5,y); R=(X1-30,y-48)
    B += [ball2(X1+22-12,y+10), run(X0-6,y-10,G1[0]-16,y-10), ghost(*G1,-1),
          pas(X1+4,y+22,G1[0]+8,y+16), numc((G1[0]+X1)/2+40,y+34,'1'),
          run(X1+2,y-4,G2[0]+16,y-4), ghost(*G2,-1),
          pas(G1[0]+16,y-2,G2[0]-16,y-2), numc((G1[0]+G2[0])/2,y-14,'2'),
          curve_run((G1[0]+4,y-18),R,(G1[0]+40,y-70)), ghost(*R,1),
          pas(G2[0]+4,y-14,R[0]-14,R[1]+8), numc((G2[0]+R[0])/2-18,(y+R[1])/2-10,'3')]
    cap='One ball: 2 plays it back to face 1, turns, and 1 plays 2 in on the run'
elif V=='9':
    # Check and turn, both ends: above the cones, 2 checks to the middle, 1 passes, 2 turns and dribbles home.
    # Below the cones the same from the other end.
    a, b = y-34, y+34
    GA=(XM-24,a); GB=(XM+24,b)
    B += [ball2(X1+22-12,y+10),
          run(X0-4,a+10,GA[0]-16,a+4), ghost(*GA,1),
          pas(X1+8,y-14,GA[0]+18,a+2), numc((GA[0]+X1)/2+20,a-14,'1'),
          wcurve((GA[0]-2,a-14),(X0-4,a-26),(GA[0]+40,a-58)),
          run(X1+4,b-10,GB[0]+16,b-4), ghost(*GB,-1),
          pas(X0-8,y+14,GB[0]-18,b-2), numc((GB[0]+X0)/2-20,b+14,'1'),
          wcurve((GB[0]+2,b+14),(X1+4,b+26),(GB[0]-40,b+58))]
    cap='Both ends at once: check to the middle, receive, turn and dribble home'
elif V=='10':
    # Open up across the body, both ends: above the cones 2 comes out to halfway, 1 passes, 2 opens up on the back foot,
    # first touch across the body out the side, then dribbles through to the far line. Below, the same from the other end.
    a, b = y-30, y+30
    GA=(XM-30,a); GB=(XM+30,b)
    B += [ball2(X1+22-12,y+10),
          run(X0-4,a+8,GA[0]-16,a+4), ghost(*GA,1),
          pas(X1+8,y-12,GA[0]+16,a+4), numc((GA[0]+X1)/2+30,a-6,'1'),
          wdrib(GA[0]+6,a-14,GA[0]+44,a-36), wdrib(GA[0]+52,a-40,X1+10,a-40),
          run(X1+4,b-8,GB[0]+16,b-4), ghost(*GB,-1),
          pas(X0-8,y+12,GB[0]-16,b-4), numc((GB[0]+X0)/2-30,b+6,'1'),
          wdrib(GB[0]-6,b+14,GB[0]-44,b+36), wdrib(GB[0]-52,b+40,X0-10,b+40)]
    cap='Both ends at once: come out to halfway, open up, touch out the side, dribble through'
if V in ('11','12'):
    # Throw-ins: 1 at the left end holds the ball up for the throw; the right line receives at the end.
    B = [x for x in B if not x.startswith('<polygon') and 'r="4.5"' not in x]
    B += [tri(X0-22,y,1,'1'), tri(X0-48,y,1), tri(X1+22,y,-1), tri(X1+48,y,-1), ball2(X0-22,y-22)]
if V=='11':
    # Chest control: 1 throws to 2's chest, 2 chests it down and passes back, 1 dribbles to the far line and passes.
    G=(X0+(XM-X0)*0.6,y)
    B += [tri(G[0],G[1],-1,'2'),
          pas(X0-8,y-16,G[0]-16,y-16), numc((X0+G[0])/2,y-30,'1'),
          pas(G[0]-14,y+14,X0-8,y+14), numc((X0+G[0])/2,y+28,'2'),
          wdrib(X0+4,y+44,XM+110,y+44), pas(XM+124,y+42,X1+14,y+14), numc(XM+170,y+46,'3')]
    cap='1 throws to 2\'s chest, 2 chests it down and passes back, 1 dribbles to the far line and passes'
elif V=='12':
    # Check and run: 2 checks in, then breaks away; 1 throws long over the shoulder; 2 collects, drives on and passes to the far line.
    S=(XM+30,y); C=(XM-40,y); R=(XM+84,y-38)
    B += [tri(S[0],S[1],-1,'2'),
          run(S[0]-14,y+12,C[0]+14,y+12), ghost(*C,-1),
          curve_run((C[0]+8,y+24),R,(XM+46,y+60)), ghost(*R,1),
          pas(X0-6,y-18,R[0]-18,R[1]-2), numc((X0+R[0])/2,(y-18+R[1])/2-14,'1'),
          wdrib(R[0]+16,R[1],X1-30,R[1]), pas(X1-18,R[1]+6,X1+14,y-14)]
    cap='2 checks in, then breaks away; 1 throws long over the shoulder; 2 drives on and passes'
if V=='13':
    # Chest control, both ends at once: one player steps out, the front of the line throws to their chest,
    # they chest it down and pass back. Swap after each throw.
    B = [x for x in B if not x.startswith('<polygon') and 'r="4.5"' not in x]
    TL=(X0+90,y); TR=(X1-90,y)
    B += [tri(X0-22,y,1), tri(X0-48,y,1), tri(X1+22,y,-1), tri(X1+48,y,-1), ball2(X0-22,y-22), ball2(X1+22,y-22),
          tri(TL[0],y,-1), tri(TR[0],y,1),
          pas(X0-6,y-14,TL[0]-16,y-14), numc((X0+TL[0])/2,y-28,'1'),
          pas(TL[0]-14,y+14,X0-6,y+14), numc((X0+TL[0])/2,y+28,'2'),
          pas(X1+6,y-14,TR[0]+16,y-14), numc((X1+TR[0])/2,y-28,'1'),
          pas(TR[0]+14,y+14,X1+6,y+14), numc((X1+TR[0])/2,y+28,'2')]
    cap=''
cap=(os.environ['LABEL']+('one ball' if V in ('8','11','12') else 'both ends at once')) if os.environ.get('LABEL') else cap
B.append(f'<text x="{XM}" y="{CH-40}" font-size="13" font-weight="500" fill="#4C606A" text-anchor="middle">{cap}</text>')
open(HERE+f'/ballwu{V}.svg','w').write(svg(CW,CH,''.join(B)))
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(device_scale_factor=1200/CW); pg.set_viewport_size({'width':CW,'height':CH}); pg.goto('file://'+HERE+f'/ballwu{V}.svg'); pg.screenshot(path=HERE+f'/ballwu{V}.png'); b.close()
