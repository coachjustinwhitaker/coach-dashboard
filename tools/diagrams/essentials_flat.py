# Essentials U10 diagrams for weeks 1 to 3 (Dec 23). Run: python3 essentials_flat.py
import os; HERE=os.path.dirname(os.path.abspath(__file__)); os.chdir(HERE)
exec(open(os.path.join(HERE,'group2_flat.py')).read().split("@game('3v3-beat-your-player-bonus')")[0])

def area(w,l,label,k=17.0):
    set_size(k,42,CW); X=(CW-w*k)/2; Y=46
    P=lambda u,v:(X+(w/2+u)*k, Y+v*k)
    B=[f'<rect x="{X-24}" y="{Y-30}" width="{w*k+48}" height="{l*k+90}" rx="14" fill="{GRASS}"/>',
       f'<rect x="{X}" y="{Y}" width="{w*k}" height="{l*k}" fill="none" stroke="{LINE}" stroke-width="1.5" stroke-dasharray="6 5"/>',
       edge(CW/2,Y+l*k+44,label)]
    for u,v in ((-w/2,0),(w/2,0),(-w/2,l),(w/2,l)): B.append(smallcone(*P(u,v)))
    return B,P,int(Y+l*k+70)

def one_v_one():
    B,P,H=area(14,20,'about 15 x 20 yds')
    B+=[pugg(*P(0,0),True),pugg(*P(0,20),False), tri(*P(0,16)), rc(*P(-1.2,9)),
        drib(*P(0,15.4),*P(4,6.5)), shot(*P(4,6),*P(0.6,1)), ball2(*P(1.2,17))]
    return B,H,'Blue beats Red on the dribble and scores.'

def shrinking():
    B,P,H=area(22,28,'about 25 x 30 yds, then narrower',k=12.5)
    B+=[pugg(*P(0,0),True),pugg(*P(0,28),False)]
    for u in (-8,8):
        B+=[f'<line x1="{P(u,0)[0]}" y1="{P(u,0)[1]}" x2="{P(u,28)[0]}" y2="{P(u,28)[1]}" stroke="#4C606A" stroke-width="1.2" stroke-dasharray="4 5"/>',smallcone(*P(u,0)),smallcone(*P(u,28))]
    B+=[rc(*P(-4,9)),rc(*P(5,13)),rc(*P(-1,18)), tri(*P(-4,23)),tri(*P(5,20)),tri(*P(-6,13)),
        pas(*P(-4,22.4),*P(4.4,20.3)), drib(*P(5,19.2),*P(1,6)), shot(*P(1,5.6),*P(0,1)), ball2(*P(-2.8,24))]
    return B,H,'Every minute the sidelines move in. Play forward before the space closes.'

def gate(P,u,v,vert=False):
    d=1.0
    return [smallcone(*P(u,v-d)),smallcone(*P(u,v+d))] if vert else [smallcone(*P(u-d,v)),smallcone(*P(u+d,v))]

def across(P,a,b,d):
    mx,my=(a[0]+b[0])/2,(a[1]+b[1])/2; dx,dy=b[0]-a[0],b[1]-a[1]; L=(dx*dx+dy*dy)**.5; px,py=-dy/L*d,dx/L*d
    return (mx,my),[smallcone(*P(mx+px,my+py)),smallcone(*P(mx-px,my-py))]

def gates():
    B,P,H=area(22,24,'8 to 10 gates, spread out',k=13.0)
    for u,v,vt in ((-6,4,False),(6,4,True),(-8,9,True),(-4,20,False),(6,20,True),(0,3,True)):
        B+=gate(P,u,v,vt)
    B+=across(P,(-6,15.5),(2.5,7.5),1.1)[1]+across(P,(3,16),(9,9),1.1)[1]
    B+=[tri(*P(-6,15.5)),tri(*P(2.5,7.5)),
        pas(*P(-4.9,14.5),*P(1.6,8.4)), run(*P(-5.8,16.2),*P(-4,21.5)), ball2(*P(-5,16.4))]
    B+=[tri(*P(3,16)),tri(*P(9,9)), pas(*P(3.9,15),*P(8.4,10))]
    return B,H,'Pass through a gate to your partner, then move to a new gate.'

def triangles():
    B,P,H=area(22,24,'scattered triangles',k=13.0)
    def t(u,v): return [smallcone(*P(u,v-1.3)),smallcone(*P(u-1.4,v+1)),smallcone(*P(u+1.4,v+1))]
    for u,v in ((-6,5),(6,6),(-0.25,11.9),(-7,19),(7,19)): B+=t(u,v)
    B+=[tri(*P(-5,15)),tri(*P(4.5,10)),
        pas(*P(-4,14.5),*P(3.6,10.4)), run(*P(-4.8,15.8),*P(0,21)), ball2(*P(-4,16))]
    return B,H,'Pass through a triangle to your partner, then move to the next one.'

WANT2={'1v1-to-endlines-goals':one_v_one,'shrinking-field':shrinking,'gates-passing':gates,'gates-passing-triangle':triangles}
for slug,f in WANT2.items():
    body,H,cap=f(); render(slug,CW,H,body); print(slug,'|',cap)
import subprocess; subprocess.run(['python3','group2_flat.py','4v4-pass-and-move'],check=True)
from PIL import Image
names=list(WANT2)+['4v4-pass-and-move']
ims=[Image.open(n+'.png').convert('RGB') for n in names]
ims=[i.resize((600,i.height*600//i.width)) for i in ims]
rows=[ims[:3],ims[3:]]
out=Image.new('RGB',(1840,sum(max(i.height for i in r) for r in rows)+40),'#888'); y=0
for r in rows:
    for n,i in enumerate(r): out.paste(i,(n*620,y))
    y+=max(i.height for i in r)+20
out.save('/mnt/user-data/outputs/Essentials diagrams weeks 1 to 3.png')
