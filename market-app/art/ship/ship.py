import bpy, math, sys, random
from mathutils import Vector
argv=sys.argv[sys.argv.index('--')+1:]; look,out,W,H,S=argv[0],argv[1],int(argv[2]),int(argv[3]),int(argv[4])
random.seed(4)
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene; col=sc.collection
LOOK={'canvas':((.62,.55,.42),(.10,.075,.05)),'black':((.022,.022,.026),(.62,.45,.18)),'crimson':((.16,.010,.012),(.72,.52,.22)),'navy':((.018,.045,.13),(.72,.56,.28))}[look]
def lin(c): return (*c,1)
def mat(name,base,rough=.6,metal=0,emit=None,es=0):
    m=bpy.data.materials.new(name); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value=lin(base); b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal
    if emit: b.inputs['Emission Color'].default_value=lin(emit); b.inputs['Emission Strength'].default_value=es
    return m
def wood(name,a,b,bands=16,along='v',rough=.55):
    m=mat(name,a,rough); nt=m.node_tree; N=nt.nodes; L=nt.links; bs=N['Principled BSDF']
    uv=N.new('ShaderNodeUVMap'); mp=N.new('ShaderNodeSeparateXYZ'); L.new(uv.outputs[0],mp.inputs[0])
    mu=N.new('ShaderNodeMath'); mu.operation='MULTIPLY'; mu.inputs[1].default_value=bands; L.new(mp.outputs[1 if along=='v' else 0],mu.inputs[0])
    fr=N.new('ShaderNodeMath'); fr.operation='FRACT'; L.new(mu.outputs[0],fr.inputs[0])
    fl=N.new('ShaderNodeMath'); fl.operation='FLOOR'; L.new(mu.outputs[0],fl.inputs[0])
    wn=N.new('ShaderNodeTexWhiteNoise'); wn.noise_dimensions='1D'; L.new(fl.outputs[0],wn.inputs['W'])
    tc=N.new('ShaderNodeTexCoord'); ns=N.new('ShaderNodeTexNoise'); mpn=N.new('ShaderNodeMapping'); mpn.inputs['Scale'].default_value=(1.2,9,9); L.new(tc.outputs['Object'],mpn.inputs[0]); L.new(mpn.outputs[0],ns.inputs['Vector']); ns.inputs['Detail'].default_value=6
    mx=N.new('ShaderNodeMath'); mx.operation='MULTIPLY_ADD'; mx.inputs[1].default_value=.55; L.new(wn.outputs['Value'],mx.inputs[0]); L.new(ns.outputs[0],mx.inputs[2])
    cr=N.new('ShaderNodeValToRGB'); cr.color_ramp.elements[0].position=.35; cr.color_ramp.elements[1].position=1.05 if False else 1.0; cr.color_ramp.elements[0].color=lin(a); cr.color_ramp.elements[1].color=lin(b); L.new(mx.outputs[0],cr.inputs[0]); L.new(cr.outputs[0],bs.inputs['Base Color'])
    gr=N.new('ShaderNodeValToRGB'); e=gr.color_ramp.elements; e[0].position=0; e[0].color=(0,0,0,1); e[1].position=.09; e[1].color=(1,1,1,1); e.new(.93).color=(1,1,1,1); e.new(1).color=(0,0,0,1); L.new(fr.outputs[0],gr.inputs[0])
    bp=N.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=.9; bp.inputs['Distance'].default_value=.05; L.new(gr.outputs[0],bp.inputs['Height']); L.new(bp.outputs[0],bs.inputs['Normal'])
    return m
HULL=wood('hull',(.030,.014,.007),(.105,.050,.022),17); DECK=wood('deck',(.12,.075,.042),(.24,.15,.085),20,'v'); SPAR=mat('spar',(.075,.042,.022),.5)
GOLD=mat('gold',(.72,.47,.16),.28,1); ROPE=mat('rope',(.09,.07,.05),.9); IRON=mat('iron',(.02,.02,.022),.45,.8)
GLOW=mat('glow',(1,.55,.18),.5,0,(1,.50,.14),9); DARK=mat('dark',(.008,.006,.005),.6)
def mesh(name,v,f,m,smooth=True,uvs=None):
    me=bpy.data.meshes.new(name); me.from_pydata(v,[],f); me.update(); o=bpy.data.objects.new(name,me); col.objects.link(o); me.materials.append(m)
    if smooth: me.polygons.foreach_set('use_smooth',[True]*len(me.polygons))
    if uvs:
        ul=me.uv_layers.new()
        for lp in me.loops: ul.data[lp.index].uv=uvs[lp.vertex_index]
    return o
def grid(name,fn,nu,nv,m,smooth=True,thick=0):
    v=[];uv=[]
    for i in range(nu+1):
        for j in range(nv+1): v.append(fn(i/nu,j/nv)); uv.append((i/nu,j/nv))
    f=[(i*(nv+1)+j,(i+1)*(nv+1)+j,(i+1)*(nv+1)+j+1,i*(nv+1)+j+1) for i in range(nu) for j in range(nv)]
    o=mesh(name,v,f,m,smooth,uv)
    if thick: md=o.modifiers.new('s','SOLIDIFY'); md.thickness=thick
    return o
def rod(a,b,r,m,r2=None,n=10):
    a,b=Vector(a),Vector(b); d=b-a; bpy.ops.mesh.primitive_cone_add(vertices=n,radius1=r,radius2=r if r2 is None else r2,depth=d.length,location=(a+b)/2); o=bpy.context.object; o.rotation_mode='QUATERNION'; o.rotation_quaternion=d.to_track_quat('Z','Y'); o.data.materials.append(m); bpy.ops.object.shade_smooth(); return o
def tube(pts,r,m,cyc=False):
    cu=bpy.data.curves.new('c','CURVE'); cu.dimensions='3D'; cu.bevel_depth=r; cu.bevel_resolution=2; sp=cu.splines.new('POLY'); sp.points.add(len(pts)-1)
    for p,q in zip(sp.points,pts): p.co=(*q,1)
    sp.use_cyclic_u=cyc; o=bpy.data.objects.new('tube',cu); col.objects.link(o); cu.materials.append(m); return o
def box(c,s,m,rot=0,bev=.02):
    bpy.ops.mesh.primitive_cube_add(size=1,location=c,rotation=(0,0,rot)); o=bpy.context.object; o.scale=s; o.data.materials.append(m)
    if bev: b=o.modifiers.new('b','BEVEL'); b.width=bev; b.segments=2
    return o
# ---- hull (x: stern -5 to bow +5)
def sheer(t):
    z=1.05+.95*max(0,(t-.45)/.55)**2.0+.35*max(0,(.5-t)/.5)**1.5
    z+=.95/(1+math.exp((t-.27)*75)); z+=.55/(1+math.exp((t-.13)*85)); z+=.42/(1+math.exp(-(t-.80)*70)); return z
def keel(t): return -1.0+1.5*max(0,(t-.86)/.14)**2+.25*max(0,(.12-t)/.12)
def beam(t): return 1.32*(1-max(0,(t-.52)/.48)**2.7)*(.74+.26*min(1,t/.32)**.7)+.015
def hull(t,s,side):
    zt,zk=sheer(t),keel(t); z=zk+(zt-zk)*s; k=math.sin(math.pi/2*min(1,s*1.55))**.75; tum=1-.16*max(0,(z-.4)/2.6)
    return ((t-.5)*10+(.55*s*max(0,(t-.8)/.2)**1.5),side*beam(t)*k*tum,z)
for sd in (1,-1): grid('hull',lambda u,v:hull(u,v,sd),150,40,HULL,thick=.10)
# transom
grid('transom',lambda u,v:(-5-.10*v,hull(0,v,1)[1]*(2*u-1),hull(0,v,1)[2]),16,24,HULL)
def railpts(s,off=.05,a=0,b=1,n=140):
    r=[]
    for i in range(n+1):
        t=a+(b-a)*i/n; p=hull(t,s,1); r.append((p[0],p[1]+off,p[2]))
    return r
for sd in (1,-1):
    for s,r,m in ((1.0,.055,SPAR),(.86,.035,GOLD),(.70,.045,SPAR),(.55,.045,SPAR)):
        tube([(x,sd*y,z) for x,y,z in railpts(s,.04)],r,m)
# deck
def deckz(t): return sheer(t)-.42
grid('deck',lambda u,v:((u-.5)*9.9,(2*v-1)*beam(u)*.92*(1-.16*max(0,(deckz(u)-.4)/2.6)),deckz(u)),120,14,DECK,smooth=False)
# glowing ports and stern windows
for sd in (1,-1):
    for i in range(8):
        t=.25+i*.072; p=hull(t,.615,1); n=.055
        box((p[0],sd*(p[1]+.045),p[2]),(.27,.07,.25),SPAR); box((p[0],sd*(p[1]+.075),p[2]),(.18,.05,.17),GLOW,bev=0); rod((p[0],sd*(p[1]+.112),p[2]-.09),(p[0],sd*(p[1]+.112),p[2]+.09),.012,SPAR)
    for i in range(3):
        t=.035+i*.052; p=hull(t,.80,1); box((p[0],sd*(p[1]+.045),p[2]),(.30,.09,.42),GOLD); box((p[0],sd*(p[1]+.08),p[2]),(.21,.06,.33),GLOW,bev=0)
        rod((p[0],sd*(p[1]+.118),p[2]-.17),(p[0],sd*(p[1]+.118),p[2]+.17),.012,SPAR); rod((p[0]-.1,sd*(p[1]+.118),p[2]),(p[0]+.1,sd*(p[1]+.118),p[2]),.012,SPAR)
for i in range(5): box((-5.09,-.62+i*.31,2.02),(.08,.22,.36),GLOW,bev=0)
# stern lanterns
for y in (-.62,0,.62):
    rod((-5.05,y,3.0),(-5.32,y,3.5),.025,GOLD); bpy.ops.mesh.primitive_uv_sphere_add(radius=.115,location=(-5.35,y,3.62)); bpy.context.object.data.materials.append(GLOW); rod((-5.35,y,3.70),(-5.35,y,3.86),.10,GOLD,0.01); rod((-5.35,y,3.46),(-5.35,y,3.52),.09,GOLD)
    l=bpy.data.lights.new('l','POINT'); l.energy=26; l.color=(1,.55,.2); l.shadow_soft_size=.15; o=bpy.data.objects.new('l',l); o.location=(-5.7,y,3.7); col.objects.link(o)
for x,z in ((-1.2,1.5),(1.8,1.6),(-3.3,2.7)):
    l=bpy.data.lights.new('l','POINT'); l.energy=38; l.color=(1,.52,.2); l.shadow_soft_size=.25; o=bpy.data.objects.new('l',l); o.location=(x,.3,z); col.objects.link(o)
# ---- masts, yards, sails
SAIL=bpy.data.materials.new('sail'); SAIL.use_nodes=True; nt=SAIL.node_tree; N=nt.nodes; L=nt.links; bs=N['Principled BSDF']; bs.inputs['Roughness'].default_value=.88
uv=N.new('ShaderNodeUVMap'); sx=N.new('ShaderNodeSeparateXYZ'); L.new(uv.outputs[0],sx.inputs[0])
ns=N.new('ShaderNodeTexNoise'); ns.inputs['Scale'].default_value=7; ns.inputs['Detail'].default_value=8; tc=N.new('ShaderNodeTexCoord'); L.new(tc.outputs['Object'],ns.inputs['Vector'])
hv=N.new('ShaderNodeMix'); hv.data_type='RGBA'; hv.inputs[6].default_value=lin(tuple(c*.72 for c in LOOK[0])); hv.inputs[7].default_value=lin(tuple(min(1,c*1.15) for c in LOOK[0])); L.new(ns.outputs[0],hv.inputs[0]); L.new(hv.outputs[2],bs.inputs['Base Color'])
wv=N.new('ShaderNodeMath'); wv.operation='MULTIPLY'; wv.inputs[1].default_value=9; L.new(sx.outputs[0],wv.inputs[0]); fr=N.new('ShaderNodeMath'); fr.operation='FRACT'; L.new(wv.outputs[0],fr.inputs[0]); gr=N.new('ShaderNodeValToRGB'); gr.color_ramp.elements[1].position=.06; L.new(fr.outputs[0],gr.inputs[0])
ad=N.new('ShaderNodeMath'); ad.operation='MULTIPLY_ADD'; ad.inputs[1].default_value=.35; L.new(ns.outputs[0],ad.inputs[0]); L.new(gr.outputs[0],ad.inputs[2]); bp=N.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=.45; bp.inputs['Distance'].default_value=.03; L.new(ad.outputs[0],bp.inputs['Height']); L.new(bp.outputs[0],bs.inputs['Normal'])
tl=N.new('ShaderNodeBsdfTranslucent'); L.new(hv.outputs[2],tl.inputs[0]); ms=N.new('ShaderNodeMixShader'); ms.inputs[0].default_value=.32; L.new(bs.outputs[0],ms.inputs[1]); L.new(tl.outputs[0],ms.inputs[2]); L.new(ms.outputs[0],N['Material Output'].inputs[0])
EMB=mat('emblem',LOOK[1],.8)
CB,SB=math.cos(math.radians(27)),math.sin(math.radians(27))
def sail(x,z0,z1,w0,w1,bul,emblem=False):
    def f(u,v,dx=0):
        a=2*u-1; h=z0+(z1-z0)*v; w=w0+(w1-w0)*v; sag=.16*(1-v)*(1-a*a)
        b=bul*(1-abs(a)**2.4)*math.sin(math.pi*(.12+.80*v))**.8
        X=b+.10+dx+.02*math.sin(9*a+3*v); return (x+X*CB+a*w*SB,-X*SB+a*w*CB,h+sag)
    grid('sail',lambda u,v:f(u,v),44,30,SAIL)
    rod((x+.06*CB-w1*1.1*SB,-.06*SB-w1*1.10*CB,z1+.04),(x+.06*CB+w1*1.1*SB,-.06*SB+w1*1.10*CB,z1+.04),.055,SPAR)
    if emblem:   # the OneMate ship's wheel, laid on the cloth
        cx,cy=.5,.50; R=.27; asp=(z1-z0)/(w0+w1)
        P=lambda r,th,dx=.018:f(cx+r*math.cos(th)*asp,cy+r*math.sin(th),dx)
        def ring(r0,r1,n=72):
            for side in (.02,-.02): grid('em',lambda u,v:P(r0+(r1-r0)*v,2*math.pi*u,side),n,1,EMB)
        ring(R*.78,R*.96); ring(R*.18,R*.32)
        for k in range(8):
            th=k*math.pi/4+math.pi/8
            for side in (.022,-.022):
                def sp(u,v):
                    r=R*(.30+u*1.02); o=(2*v-1)*(.013 if u<.66 else .024); th2=th+o/max(r,.02); return P(r,th2,side)
                grid('sp',sp,16,1,EMB)
def mast(x,zb,zt,r): rod((x,0,zb),(x,0,zt),r,SPAR,r*.45,14)
mast(2.55,0,8.3,.13); mast(-.35,0,9.5,.15); mast(-3.15,1,7.3,.11)
sail(2.55,2.35,4.65,2.05,1.75,.62); sail(2.55,4.85,6.65,1.72,1.30,.50); sail(2.55,6.82,7.85,1.24,.86,.32)
sail(-.35,2.35,5.15,2.35,2.0,.72,True); sail(-.35,5.38,7.45,1.96,1.45,.56); sail(-.35,7.62,8.85,1.38,.95,.36)
sail(-3.15,4.55,6.2,1.35,1.0,.40)
rod((-4.75,0,3.2),(-2.35,0,3.35),.05,SPAR)      # spanker
grid('spank',lambda u,v:(-3.25-1.45*u*(1-.25*v),.30*math.sin(math.pi*u)*math.sin(math.pi*(.15+.7*v)),3.32+1.05*v+.25*u*v),20,14,SAIL)
rod((4.35,0,1.95),(7.25,0,3.35),.10,SPAR,.04)    # bowsprit
def jib(tip,base,foot,b):
    a,bv,cv=Vector(tip),Vector(base),Vector(foot)
    grid('jib',lambda u,v:tuple(a*(v)+(bv*(1-u)+cv*u)*(1-v)+Vector((0,b*math.sin(math.pi*u)*math.sin(math.pi*min(1,(1-v)*1.0))*1.0,0))),18,18,SAIL)
jib((2.75,0,7.0),(6.95,0,3.25),(4.1,0,2.75),.45); jib((2.75,0,5.6),(5.75,0,2.7),(3.6,0,2.45),.35)
for a,b in (((7.2,0,3.35),(2.6,0,8.1)),((6.9,0,3.2),(2.65,0,6.9)),((2.55,0,8.2),(-.3,0,9.2)),((-.35,0,9.3),(-3.1,0,7.1)),((-3.15,0,7.2),(-5.0,0,3.2)),((2.4,0,6.6),(-.3,0,3.4))): rod(a,b,.012,ROPE,n=6)
# shrouds with ratlines
for x,zt in ((2.55,6.7),(-.35,7.5),(-3.15,6.2)):
    for sd in (1,-1):
        base=[]
        for k in range(6):
            xb=x-.75+k*.27-.1; t=xb/10+.5; p=hull(t,.97,1); base.append(Vector((p[0],sd*(p[1]+.08),p[2])))
        top=Vector((x,sd*.10,zt*.80+.5)); 
        for b in base: rod(b,top,.013,ROPE,n=5)
        for j in range(1,17):
            f=j/20; tube([tuple(b.lerp(top,f)) for b in base],.007,ROPE)
for x,z in ((-.35,7.52),(2.55,6.72)): rod((x,0,z-.05),(x,0,z+.24),.17,SPAR,.25,18)
FLAG=mat('flag',LOOK[0] if look!='canvas' else (.03,.03,.034),.8)
for x,z,l in ((-.35,9.45,1.7),(2.55,8.25,1.1),(-3.15,7.25,.9)): grid('fl',lambda u,v:(x+l*u*.96,.16*math.sin(6*u+1)*u,z+(v-.5)*.42*(1-.55*u)-.16*u*u),24,4,FLAG)
bpy.ops.mesh.primitive_uv_sphere_add(radius=.07,location=(-.35,0,9.55)); bpy.context.object.data.materials.append(GOLD)
# figurehead: a gilt scroll
tube([(5.35+.28*math.cos(a)*(1-a/9),0,1.75+.28*math.sin(a)*(1-a/9)+.18) for a in [i*.2 for i in range(36)]],.05,GOLD)
# ship group: heel + bob
emp=bpy.data.objects.new('ship',None); col.objects.link(emp)
for o in list(col.objects):
    if o is not emp and o.parent is None: o.parent=emp
emp.rotation_euler=(math.radians(-3),math.radians(-1.6),0); emp.location=(0,0,-.38)
# ---- sea
bpy.ops.mesh.primitive_plane_add(size=1); sea=bpy.context.object; md=sea.modifiers.new('o','OCEAN'); md.geometry_mode='GENERATE'; md.repeat_x=5; md.repeat_y=5; md.resolution=md.viewport_resolution=13; md.spatial_size=34; md.wave_scale=.75; md.choppiness=1.1; md.wind_velocity=9; md.wave_scale_min=.02; md.time=3.2; md.random_seed=5; md.wave_alignment=.3
SEA=mat('sea',(.0025,.010,.016),.06); b=SEA.node_tree.nodes['Principled BSDF']; b.inputs['IOR'].default_value=1.33
nt=SEA.node_tree; n=nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=2.4; n.inputs['Detail'].default_value=9; t=nt.nodes.new('ShaderNodeTexCoord'); nt.links.new(t.outputs['Object'],n.inputs['Vector']); bu=nt.nodes.new('ShaderNodeBump'); bu.inputs['Strength'].default_value=.22; bu.inputs['Distance'].default_value=.12; nt.links.new(n.outputs[0],bu.inputs['Height']); nt.links.new(bu.outputs[0],b.inputs['Normal'])
sea.data.materials.append(SEA); sea.location=(-70,-85,-.12); 
# foam along the waterline
FOAM=bpy.data.materials.new('foam'); FOAM.use_nodes=True; nt=FOAM.node_tree; N=nt.nodes; L=nt.links; tr=N.new('ShaderNodeBsdfTransparent'); df=N.new('ShaderNodeBsdfDiffuse'); df.inputs[0].default_value=(.55,.62,.66,1); mx=N.new('ShaderNodeMixShader'); no=N.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value=5.5; no.inputs['Detail'].default_value=12; no.inputs['Roughness'].default_value=.72; tc=N.new('ShaderNodeTexCoord'); L.new(tc.outputs['Object'],no.inputs['Vector']); uvn=N.new('ShaderNodeUVMap'); sp=N.new('ShaderNodeSeparateXYZ'); L.new(uvn.outputs[0],sp.inputs[0]); su=N.new('ShaderNodeMath'); su.operation='SUBTRACT'; L.new(no.outputs[0],su.inputs[0]); sc2=N.new('ShaderNodeMath'); sc2.operation='MULTIPLY_ADD'; sc2.inputs[1].default_value=.42; sc2.inputs[2].default_value=.40; L.new(sp.outputs[1],sc2.inputs[0]); L.new(sc2.outputs[0],su.inputs[1]); mu=N.new('ShaderNodeMath'); mu.operation='MULTIPLY'; mu.use_clamp=True; mu.inputs[1].default_value=5; L.new(su.outputs[0],mu.inputs[0]); L.new(mu.outputs[0],mx.inputs[0]); L.new(tr.outputs[0],mx.inputs[1]); L.new(df.outputs[0],mx.inputs[2]); L.new(mx.outputs[0],N['Material Output'].inputs[0])
#for sd in (1,-1): grid('foam',lambda u,v:((u-.5)*11.6-.6,sd*(beam(max(0,min(1,u*1.05)))*.96+v*(.35+1.0*(1-u))),.16+.07*math.sin(17*u)*math.sin(5*u+sd)),160,14,FOAM)
# ---- light
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; nt=w.node_tree; N=nt.nodes; L=nt.links; bg=N['Background']; tc=N.new('ShaderNodeTexCoord'); se=N.new('ShaderNodeSeparateXYZ'); L.new(tc.outputs['Generated'],se.inputs[0]); cr=N.new('ShaderNodeValToRGB'); e=cr.color_ramp.elements; e[0].position=.0; e[0].color=(.035,.050,.066,1); e[1].position=.45; e[1].color=(.003,.005,.009,1); e.new(.10).color=(.020,.032,.046,1); L.new(se.outputs[2],cr.inputs[0]); L.new(cr.outputs[0],bg.inputs[0]); bg.inputs[1].default_value=1.0
def sun(rot,e,c,a): l=bpy.data.lights.new('s','SUN'); l.energy=e; l.color=c; l.angle=a; o=bpy.data.objects.new('s',l); o.rotation_euler=rot; col.objects.link(o)
sun((math.radians(60),0,math.radians(20)),2.4,(.72,.84,1),.03)      # moon on the near side
sun((math.radians(-68),0,math.radians(28)),2.3,(.62,.78,1),.05)      # rim from behind
a=bpy.data.lights.new('a','AREA'); a.energy=900; a.size=9; a.color=(1,.80,.58); o=bpy.data.objects.new('a',a); o.location=(6,-13,7); o.rotation_euler=(Vector((0,0,4))-o.location).to_track_quat('-Z','Y').to_euler(); col.objects.link(o)
cam=bpy.data.cameras.new('c'); co=bpy.data.objects.new('c',cam); col.objects.link(co); sc.camera=co; cam.lens=52; co.location=(9.6,-19.5,2.7); co.rotation_euler=(Vector((.55,0,3.92))-co.location).to_track_quat('-Z','Y').to_euler()
cut=argv[5] if len(argv)>5 else ''
if cut:
    sc.render.film_transparent=True; sc.render.image_settings.color_mode='RGBA'
    ships=set(o for o in col.objects if o.parent is emp)
    for o in list(col.objects):
        if o.type in ('MESH','CURVE'): o.visible_camera=(o in ships) if cut=='ship' else (o is sea)
        if cut=='sea' and o in ships: o.hide_render=True
sc.render.engine='CYCLES'; sc.cycles.samples=S; sc.cycles.use_denoising=True; sc.cycles.max_bounces=5; sc.cycles.transparent_max_bounces=8; sc.cycles.sample_clamp_indirect=4
sc.render.resolution_x=W; sc.render.resolution_y=H; sc.view_settings.view_transform='AgX'; sc.view_settings.look='AgX - Medium High Contrast'; sc.view_settings.exposure=.55
sc.render.image_settings.file_format='PNG'; sc.render.filepath=out; bpy.ops.render.render(write_still=True)
