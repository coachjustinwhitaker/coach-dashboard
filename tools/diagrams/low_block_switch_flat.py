# Low Block Switch, three stages. CURVE=1 draws stage 3 with the curved run (the one in use).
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
k=5.5; X,Y=30,55
P=lambda x,y:(X+x*k,Y+y*k)
def base(cones_extra=()):
    B=end_of_field(X,Y,k,80,60)
    cones=[(8.0,10.9),(9.2,10.9),(8.3,26.3),(28.4,18.6),(25.8,26.7),(27.2,26.7),(54.3,18.6),(51.6,26.8),(53.4,26.8),(69.4,11.8),(70.9,11.6),(73.0,28.4)]
    return B+[smallcone(*P(x,y)) for x,y in cones]+[gkr(*P(40,1.6))]
def caption(t): return [text(X+40*k,Y+60*k+70,t,17,w=700,c=NAVY)]
POST=(43.4,0.4)
# 1: stage 1, no defense
B=base()+[
    tri(*P(26.3,18.1),'8'), tri(*P(51.7,18.1),'6'), tri(*P(70.3,27.7),'7'), tri(*P(7.75,24.2),'11'), ball(*P(9.3,24.6)),
    tri(*P(6.6,28.8),'3'), tri(*P(70.8,31.0),'2'),
    drib(*P(7.3,23.0),*P(8.4,12.0)), pas(*P(9.6,13.3),*P(25.6,25.6)),
    run(*P(26.3,19.2),*P(26.2,24.6)), run(*P(51.7,19.2),*P(51.5,24.6)),
    pas(*P(27.4,24.8),*P(52.5,24.9)), pas(*P(53.0,24.3),*P(67.6,14.5)),
    run(*P(70.4,26.2),*P(68.8,13.6)), shot(*P(67.4,13.0),*P(*POST))]+caption('1 · No defense')

def leg(x1,y1,x2,y2):  # first leg of a two-leg run: dashed, no arrowhead
    L=math.hypot(x2-x1,y2-y1); d=min(12,L*0.15); x1,y1=x1+(x2-x1)*d/L,y1+(y2-y1)*d/L
    return f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{LINE}" stroke-width="2.2" stroke-dasharray="7 5"/>'
def run2(a,b,c):  # two straight legs, arrowhead on the second
    L=math.hypot(c[0]-b[0],c[1]-b[1]); d=min(12,L*0.15)
    ex,ey=c[0]-(c[0]-b[0])*d/L,c[1]-(c[1]-b[1])*d/L
    return leg(*a,*b)+f'<line x1="{b[0]}" y1="{b[1]}" x2="{ex}" y2="{ey}" stroke="{LINE}" stroke-width="2.2" stroke-dasharray="7 5"/>'+head(b[0],b[1],ex,ey,LINE)
def curve_run(a,c,ctrl):
    # one gentle dashed curve for a long arcing run, arrowhead on the end
    import math as m
    pts=[(((1-t)**2)*a[0]+2*(1-t)*t*ctrl[0]+t*t*c[0], ((1-t)**2)*a[1]+2*(1-t)*t*ctrl[1]+t*t*c[1]) for t in [i/40 for i in range(41)]]
    pts=pts[2:-2]
    d=" ".join(f"{x:.1f},{y:.1f}" for x,y in pts)
    return f'<polyline points="{d}" fill="none" stroke="{LINE}" stroke-width="2.2" stroke-dasharray="7 5"/>'+head(*pts[-2],*pts[-1],LINE)
def common():
    B=end_of_field(X,Y,k,80,60)+[gkr(*P(40.2,1.6))]
    B+=[rsm(*P(x,y)) for x,y in [(17.2,7.2),(26.2,7.4),(35.0,7.6),(47.9,7.6),(26.8,15.3),(39.5,15.7)]]
    B+=[tri(*P(31.3,11.7),'9'), run(*P(31.3,11.7),*P(28.3,8.3)),
        tri(*P(44.8,11.6),'10'), run(*P(44.8,11.6),*P(37.9,8.3)),
        tri(*P(8.0,18.8),'11'), ball(*P(9.8,19.1)), drib(*P(8.7,16.9),*P(12.4,10.4)),
        pas(*P(13.9,11.7),*P(18.4,22.6)),
        tri(*P(19.2,17.4),'8'), run(*P(19.2,18.4),*P(19.0,23.4)), run(*P(19.4,24.4),*P(29.1,33.7)),
        pas(*P(20.3,23.6),*P(41.4,24.0)),
        tri(*P(42.5,17.8),'6'), run(*P(42.5,18.8),*P(42.2,23.6)),
        tri(*P(6.8,36.1),'3'), tri(*P(70.7,36.4),'2')]
    return B
POST2=(44.4,0.4)
import os
CURVE=os.environ.get('CURVE')=='1'
B2=common()+[tri(*P(62.0,18.1),'7'), run(*P(61.6,17.6),*P(56.2,13.9)),
    pas(*P(44.7,23.1),*P(54.7,15.6)), shot(*P(55.4,12.3),*P(*POST2))]+caption('2 · Passive and shifting')
B3=common()+[tri(*P(62.0,18.1),'7'), run(*P(61.4,17.0),*P(49.6,8.9)),
    (curve_run(P(70.2,35.4),P(58.8,12.2),P(68.6,17.0)) if CURVE else run2(P(70.2,35.2),P(65.8,22.0),P(58.8,12.2))),
    pas(*P(44.7,23.1),*P(57.3,12.9)), shot(*P(57.9,11.0),*P(*POST2))]+caption('3 · Half pressure')
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(device_scale_factor=1200/500); pg.set_viewport_size({'width':500,'height':490})
    for n,body in ((('lbsA',B),('lbsB',B2),('lbsC',B3)) if not CURVE else (('lbsCcurve',B3),)):
        open(n+'.svg','w').write(svg(500,490,''.join(body))); pg.goto('file://'+HERE+f'/{n}.svg'); pg.screenshot(path=f'./{n}.png')
    b.close()
