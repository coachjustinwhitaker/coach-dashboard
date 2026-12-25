import json,re,functools,http.server,threading,base64,sys
from playwright.sync_api import sync_playwright
from PIL import Image,ImageDraw,ImageFont
R='/home/claude/coach-dashboard'
def P(s):  # "us b1 3 4 label"
    out=[]
    for l in s.strip().split('\n'):
        t,i,x,y,*r=l.split(); o={'t':t,'x':float(x),'y':float(y)}
        if i!='-': o['id']=i
        for q in r:
            if q.startswith('rot='): o['rot']=int(q[4:])
            else: o['label']=q
        out.append(o)
    return out
def pt(s): return [float(v) for v in s.split(',')] if ',' in s else s
def Ls(s):
    out=[]
    for l in s.strip().split('\n'):
        t,a,b,*r=l.split(); o={'t':t,'from':pt(a),'to':pt(b)}
        for q in r:
            k,v=q.split('=')
            o[k]=pt(v) if k=='bend' else (int(v) if v.isdigit() else v)
        out.append(o)
    return out
def grid(w,l,items,lines,zones=None,more=''):
    c=[{'t':'cone','x':x,'y':y} for x,y in((0,0),(w,0),(0,l),(w,l))]
    d={'view':{'kind':'grid','width':w,'length':l},'items':c+P(items),'lines':Ls(lines)}
    if zones: d['zones']=zones
    return d
D={}
D['street-skills-showdown']=('Street Skills Showdown',grid(8,20,'''
cone - 2.4 0
cone - 5.6 0
cone - 2.4 20
cone - 5.6 20
us b1 4 15.6
ball - 4.55 15.9
them r1 4.2 8.6
us - -0.55 8
us - -0.55 11
them - 8.55 8
them - 8.55 11''','''
dribble b1 4,10.9 by=b1
dribble 3.5,10.5 4,-0.6 bend=0.2,7 by=b1
run r1 6.1,9.4'''))
D['rondo-5v3-drive-the-gate']=('Win It, Drive the Gate',grid(15,15,'''
cone - 5.5 0
cone - 9.5 0
them r1 0 4.6
them r2 0 10.6
them r3 7 15
them r4 15 10.6
them r5 15 4.6
ball - 15.4 11.2
us b1 10.2 7.6
us b2 3.4 6.2
us b3 11.6 3.6''','''
pass r4 8.2,10.6
run b1 8.4,9.9
dribble 7.1,10 7.5,-0.8 bend=5.4,5 by=b1'''))
two='''
goal - 9 0
goal - 40 9 rot=90
'''
D['breakaway-decision-game']=('Pick Your Goal',grid(40,36,two+'''them g1 8 2.4 GK
them g2 37.6 7.6 GK
coach c 29 32
balls - 32 33
us b1 14 32''','''
pass c 19.6,24.4
run b1 18.2,24.8
dribble 19,23 20,15.4 by=b1
shot 18.8,14 11.6,1.2 num=A
shot 21.8,14.4 38.8,11.2 num=B'''))
D['receive-drive-shoot']=('Receive, Drive, Shoot',grid(40,36,two+'''coach c 28 19.5
balls - 30.6 20.4
us b1 17 30.6
us - 17 34
us - 29 30.6
us - 29 34''','''
pass c b1
dribble 16.4,28.6 15.6,18.6 by=b1 bend=14.6,24
shot 15.2,17 11.4,1.2'''))
D['finishing-chaos-game']=('Finishing Chaos',grid(44,40,'''
goal - 9 0
goal - 44 10 rot=90
them g1 8 2.5 GK
them g2 41.4 9 GK
coach c 3 29
balls - 2.4 32.6
us b1 26 21.5
us b2 32 12.5
us b3 14 28
us b4 31 27
them r1 12 11
them r2 25 10.5
them r3 34 18
them r4 19.5 23''','''
pass c 19.6,15.8
run b1 21.2,16
shot 19.4,14 11.8,1.3'''))
D['win-the-second-ball']=('Win the Second Ball',grid(10,10,'''
minigoal - 5 0 rot=0
minigoal - 5 10 rot=180
coach c -0.7 5
us b1 10 7.4
us b2 0 1.8
them r1 10 2.6
them r2 0 8.4''','''
pass c 4.6,5
run b1 5.6,5.3
run r1 6.4,4
dribble 4.7,4.3 3.6,2.5 by=b1
shot 3.7,2.1 4.7,0.35'''))
D['win-the-second-ball'][1]['items'].append({'t':'ball','x':-0.2,'y':5.5})
third=35/3
D['4v4-two-in-the-final-third']=('Stay Connected',grid(30,35,'''
minigoal - 15 0 rot=0
minigoal - 15 35 rot=180
cone - 0 11.67
cone - 30 11.67
cone - 0 23.33
cone - 30 23.33
them r1 19.5 19
ball - 20.6 19.6
them r2 8 18.4
them r3 7.6 28
them r4 23 30.4
us b1 16.6 26
us b2 11.2 26.4
us b3 18 31
us b4 12.6 31''','''
pass r1 21.4,25.6
run b1 20.2,26
run b2 14.6,26.3
dribble 22.4,24.8 25.4,14.4 by=b1'''
,[{'x':0,'y':0,'w':30,'h':third},{'x':0,'y':2*third,'w':30,'h':third}]))
D['the-pit']=('The Pit',grid(18,18,'''
minigoal - 9 0 rot=0
minigoal - 9 18 rot=180
minigoal - 0 9 rot=-90
minigoal - 18 9 rot=90
them r1 2 9
ball - 2.7 9.8
them r2 9.4 9
them r3 16 9
us b1 5.6 13.4
us b2 9 5
us b3 12.8 11.2''','''
pass r1 7.2,8.4
run b1 3.3,10.6
run b2 7.6,7.6'''))
D['rondo-4v1-press-and-intercept']=('Press and Intercept',grid(8,8,'''
them r1 4 0
them r2 8 4.2
them r3 4 8
them r4 0 3.8
ball - -0.05 4.4
us b1 3.2 4.6''','''
pass r4 r1 num=1
pass r1 6,2.1 num=2
run b1 5.6,2.7'''))
D['3v3-everybody-plays']=('Show for the Ball',grid(30,35,'''
minigoal - 15 0 rot=0
minigoal - 15 35 rot=180
us b1 8.5 27.5
ball - 9.6 28.2
us b2 23.4 17.4
us b3 7.6 15
them r1 9.6 22.4
them r2 16.2 21.8
them r3 11.6 7''','''
run b2 21.2,25
pass b1 19.6,26 num=1
pass 20.6,24.2 17.6,12 num=2
run b3 16.2,11.2
shot 16.8,9.8 15.4,1'''))
D['split-the-lines-then-shoot']=('Split the Lines, Then Shoot',grid(30,36,'''
goal - 15 0
goal - 15 36 rot=180
them g1 13.8 2.3 GK
us g2 15 33.4 GK
us a1 7.4 8
ball - 6.4 8.8
us a2 15 8.4
us a3 23.6 8
them d1 6 15
them d2 14.6 15
them d3 23.8 15
us c1 5.4 21.6
us c2 13 21.8
us c3 23 21.6
them e1 7 28.6
them e2 15 28.2
them e3 23 28.6''','''
pass a1 c2 num=1
pass c2 a3 num=2
shot 22.4,6.4 17.8,0.9'''))
D['play-through-the-neutral']=('Play Through the Neutral',grid(30,40,'''
minigoal - 15 0 rot=0
minigoal - 15 40 rot=180
cone - 0 13.33
cone - 30 13.33
cone - 0 26.67
cone - 30 26.67
neutral n1 20 26.67
neutral n2 11 13.33
us b1 13 34.4
ball - 14.1 35
us b2 24 33.6
us b3 6.4 31
them r1 13 29.2
them r2 18 18.4
them r3 15 8''','''
pass b1 n1 num=1
pass n1 11.2,20.4 num=2
run b3 9.8,21'''
,[{'x':0,'y':40/3,'w':30,'h':40/3}]))
D['spot-the-two-on-one']=('Spot the Two on One',grid(20,30,'''
minigoal - 5.5 0 rot=0
minigoal - 14.5 0 rot=0
minigoal - 5.5 30 rot=180
minigoal - 14.5 30 rot=180
us b1 9.4 20.6
ball - 10.4 21.2
us b2 2.6 14.8
them r1 7 12.2
us b3 16.6 17
us b4 14.4 24
us b5 5.4 25.4
them r2 13.6 11.4
them r3 15.6 6.4''','''
dribble b1 8.6,16.4 by=b1
pass 7.8,15.8 b2 num=1
run 9.6,15.6 9.4,7 by=b1
pass b2 8,6.6 num=2
shot 8.6,5.2 6.1,0.6'''))
D['battle-box-fast-break']=('Battle Box: Fast Break',{'view':{'kind':'field','format':'9v9','width':50,'depth':41},'items':P('''
goal - 25 0
them g 24 2.2 GK
us b1 22 34
ball - 23.4 34.8
us b2 36.5 30.5
us b3 12.5 31
us b4 29.6 37
us o1 3 20
us o2 47 20
them r1 17.6 15.6
them r2 26 14.6
them r3 32 19.4
them r4 20 23.4'''),'lines':Ls('''
dribble b1 25.4,26.4 by=b1
pass 27,25.8 o2 num=1
run b2 33.6,8.6 bend=38.6,17
pass o2 35,7.8 num=2
shot 32.4,7 27.4,0.9''')})
D['numbers-forward']=('Numbers Forward',grid(20,25,'''
minigoal - 5.5 0 rot=0
minigoal - 14.5 0 rot=0
minigoal - 5.5 25 rot=180
minigoal - 14.5 25 rot=180
cone - 0 8.33
cone - 20 8.33
us b1 8 18.4
ball - 9 19
us b2 2.4 13
us b3 16.2 13
us b4 10.6 12.6
them r1 7.8 3.6
them r2 13 3.4
them r3 13.4 10.6
them r4 11.8 16.8''','''
pass b1 4.7,7
run b2 3.4,6.8
run b4 10.2,6.4
run b3 16,5.8
shot 4,5.4 5.2,0.6'''
,[{'x':0,'y':0,'w':20,'h':25/3}]))
if __name__=='__main__':
    docs={k:{'name':n,'stages':[{'name':'','d':d}]} for k,(n,d) in D.items()}
    json.dump(docs,open('docs.json','w'))
    class Q(http.server.SimpleHTTPRequestHandler):
        def log_message(s,*a):pass
    sv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Q,directory=R));threading.Thread(target=sv.serve_forever,daemon=True).start()
    with sync_playwright() as p:
        b=p.chromium.launch();pg=b.new_page();pg.goto(f'http://127.0.0.1:{sv.server_port}/draw/README.md')
        for k,v in docs.items():
            r=pg.evaluate('''async d=>{const {toPng}=await import('/draw/picture.js'),{check}=await import('/draw/diagram-engine.js');const bl=await toPng(d),u=new Uint8Array(await bl.arrayBuffer());let s='';for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode(...u.subarray(i,i+8192));return [btoa(s),check(d)]}''',v['stages'][0]['d'])
            open(k+'.png','wb').write(base64.b64decode(r[0]))
            if r[1]: print(k,r[1])
        b.close()
    ks=list(docs)
    f=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',24)
    for n in range(0,15,5):
        S=Image.new('RGB',(5*560,1000),'white');d=ImageDraw.Draw(S)
        for i,k in enumerate(ks[n:n+5]):
            im=Image.open(k+'.png').convert('RGB');im.thumbnail((540,930));S.paste(im,(i*560+10,45));d.text((i*560+10,8),docs[k]['name'],font=f,fill='black')
        S.save(f'new{n//5}.png')
