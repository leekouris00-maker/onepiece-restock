import bpy, math, sys
from mathutils import Vector
a=sys.argv[sys.argv.index('--')+1:]; mode,out,W,H,S=a[0],a[1],int(a[2]),int(a[3]),int(a[4])
src=open('ship.py').read(); exec(src[src.index('def lin(c)'):src.index('HULL=wood')].replace('lin(c)','lin(c)'),globals()) if False else None
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene; col=sc.collection
i=src.index('def lin(c)'); j=src.index('HULL=wood'); exec(src[i:j]); k=src.index('def mesh('); l=src.index('# ---- hull'); exec(src[k:l])
WOOD=wood('w',(.030,.014,.007),(.17,.080,.035),5,'v',.42); WOODL=wood('wl',(.030,.014,.007),(.17,.080,.035),7,'u',.42); LEATH=mat('le',(.055,.022,.012),.6)
GOLD=mat('g',(.70,.45,.15),.30,1); IRON=mat('i',(.05,.045,.04),.42,.9); VEL=mat('v',(.10,.010,.014),.95)
VEL.node_tree.nodes['Principled BSDF'].inputs['Sheen Weight'].default_value=.6
X,Y,Z=1.55,.95,1.12; T=.08; front=[];rest=[]
def panel(pts,n,m,th=T):
    o=mesh('p',pts,[(0,1,2,3)],m,False,[(0,0),(1,0),(1,1),(0,1)]); md=o.modifiers.new('s','SOLIDIFY'); md.thickness=th; md.offset=0; b=o.modifiers.new('b','BEVEL'); b.width=.012; b.segments=2; return o
f=panel([(-X,-Y,0),(X,-Y,0),(X,-Y,Z),(-X,-Y,Z)],0,WOOD); front.append(f)
rest+=[panel([(-X,Y,0),(X,Y,0),(X,Y,Z),(-X,Y,Z)],0,WOOD),panel([(-X,-Y,0),(-X,Y,0),(-X,Y,Z),(-X,-Y,Z)],0,WOOD),panel([(X,-Y,0),(X,Y,0),(X,Y,Z),(X,-Y,Z)],0,WOOD),panel([(-X,-Y,.03),(X,-Y,.03),(X,Y,.03),(-X,Y,.03)],0,VEL)]
rest.append(panel([(-X+.06,Y-.06,.05),(X-.06,Y-.06,.05),(X-.06,Y-.06,Z),(-X+.06,Y-.06,Z)],0,VEL,.02))
def strap(p0,p1,w=.10,m=GOLD,dy=0):   # flat metal band on the front face
    x0,z0=p0;x1,z1=p1; o=box(((x0+x1)/2,-Y-T/2-.012,(z0+z1)/2),(abs(x1-x0)+w,.035,abs(z1-z0)+w),m,bev=.01); return o
for g in (strap((-X,.03),(X,.03)),strap((-X,Z-.03),(X,Z-.03),.08),strap((-X+.01,0),(-X+.01,Z)),strap((X-.01,0),(X-.01,Z)),strap((-.78,0),(-.78,Z),.11),strap((.78,0),(.78,Z),.11)): front.append(g)
def rivet(x,y,z,r=.028,m=GOLD):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r,location=(x,y,z),segments=12,ring_count=8); o=bpy.context.object; o.scale[1]=.6; o.data.materials.append(m); bpy.ops.object.shade_smooth(); return o
for x in (-X+.01,-.78,.78,X-.01):
    for z in (.03,.32,.60,.86,Z-.03): front.append(rivet(x,-Y-.078,z))
for x in (-X-.045,X+.045):   # sides: bands and handle
    for y in (-Y,Y): rest.append(box((x,y*.985,Z/2),(.035,.12,Z),GOLD))
    for z in (.03,Z-.03): rest.append(box((x,0,z),(.035,2*Y,.09),GOLD))
    rest.append(tube([(x+math.copysign(.03+.13*math.sin(t*math.pi/10),x),-.30+.06*t,.66-.10*math.sin(t*math.pi/10)) for t in range(11)],.032,LEATH))
# lid: an arched top, built closed then swung about the back hinge
R=Y; lid=[]
def arc(u,v,r=1.0,rise=.62): th=math.pi*v; return (-X+2*X*u,-R*math.cos(th)*r,Z+.02+rise*math.sin(th)*r)
o=grid('lid',lambda u,v:arc(u,v),2,40,WOODL if False else WOOD,True,.0); 
m2=wood('w2',(.030,.014,.007),(.17,.080,.035),9,'v',.42); o.data.materials.clear(); o.data.materials.append(m2); md=o.modifiers.new('s','SOLIDIFY'); md.thickness=.07; md.offset=-1 ; lid.append(o)
o=grid('lin',lambda u,v:arc(.03+.94*u,.02+.96*v,.86),2,30,VEL); lid.append(o)
for s in (-1,1):
    v=[(s*X,0,Z+.02)]+[(s*X,-R*math.cos(math.pi*t/30),Z+.02+.62*math.sin(math.pi*t/30)) for t in range(31)]
    o=mesh('cap',v,[(0,t+1,t+2) for t in range(30)],WOOD,False,[(p[1],p[2]*.8) for p in v]); md=o.modifiers.new('s','SOLIDIFY'); md.thickness=.07; md.offset=0; lid.append(o)
for x in (-X+.01,-.78,.78,X-.01):
    o=grid('b',lambda u,v:(x-.055+.11*u,-R*1.045*math.cos(math.pi*v),Z+.02+.655*math.sin(math.pi*v)),2,40,GOLD,True,.03); lid.append(o)
    for t in range(1,8): 
        th=math.pi*t/8; r=rivet(x,-R*1.065*math.cos(th),Z+.02+.675*math.sin(th)); lid.append(r)
lid.append(box((0,-Y-.055,Z+.06),(2*X+.10,.035,.09),GOLD,bev=.01))
# clasp with the wheel
lid.append(box((0,-Y-.085,Z+.02),(.30,.04,.24),GOLD,bev=.03)); 
bpy.ops.mesh.primitive_cylinder_add(radius=.235,depth=.05,location=(0,-Y-.085,.74),rotation=(math.pi/2,0,0),vertices=48); p=bpy.context.object; p.data.materials.append(IRON); b=p.modifiers.new('b','BEVEL'); b.width=.015; b.segments=2; front.append(p)
def ring(R0,r,m): return tube([(R0*math.cos(t*math.pi/24),-Y-.125,.74+R0*math.sin(t*math.pi/24)) for t in range(48)],r,m,True)
front+= [ring(.150,.017,GOLD),ring(.050,.016,GOLD),ring(.232,.014,GOLD)]
for t in range(8):
    c,s=math.cos(t*math.pi/4+math.pi/8),math.sin(t*math.pi/4+math.pi/8); front.append(rod((.05*c,-Y-.125,.74+.05*s),(.195*c,-Y-.125,.74+.195*s),.011,GOLD))
hinge=bpy.data.objects.new('h',None); col.objects.link(hinge); hinge.location=(0,Y,Z+.02); bpy.context.view_layer.update()
for o in lid: o.parent=hinge; o.matrix_parent_inverse=hinge.matrix_world.inverted()
ang=0 if mode=='closed' else 102; hinge.rotation_euler=(-math.radians(ang),0,0)
if mode!='closed':
    lt=bpy.data.lights.new('in','AREA'); lt.energy=42; lt.size=1.5; lt.color=(1,.66,.32); o=bpy.data.objects.new('in',lt); o.location=(0,.1,.25); o.rotation_euler=(math.pi,0,0); col.objects.link(o)
if mode=='front':     # only the front face shows; everything else still lights it but is held out
    for o in list(col.objects):
        if o.type in('MESH','CURVE') and o not in front: o.visible_camera=False
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.05,.06,.075,1); w.node_tree.nodes['Background'].inputs[1].default_value=.8
def area(loc,e,s,c,at=(0,0,.7)):
    l=bpy.data.lights.new('a','AREA'); l.energy=e; l.size=s; l.color=c; o=bpy.data.objects.new('a',l); o.location=loc; o.rotation_euler=(Vector(at)-o.location).to_track_quat('-Z','Y').to_euler(); col.objects.link(o)
area((-4,-5,5),420,3,(1,.86,.68)); area((5,-3,3),130,2.5,(.62,.78,1)); area((0,5,5),300,3,(.7,.82,1)); area((0,-6,1.2),70,4,(1,.9,.8))
cam=bpy.data.cameras.new('c'); co=bpy.data.objects.new('c',cam); col.objects.link(co); sc.camera=co; cam.lens=70; co.location=(0,-10.2,3.6); co.rotation_euler=(Vector((0,0,1.30))-co.location).to_track_quat('-Z','Y').to_euler()
sc.render.engine='CYCLES'; sc.cycles.samples=S; sc.cycles.use_denoising=True; sc.render.film_transparent=True; sc.render.resolution_x=W; sc.render.resolution_y=H
sc.view_settings.view_transform='AgX'; sc.view_settings.look='AgX - Medium High Contrast'; sc.view_settings.exposure=.35; sc.render.image_settings.color_mode='RGBA'; sc.render.filepath=out; bpy.ops.render.render(write_still=True)
