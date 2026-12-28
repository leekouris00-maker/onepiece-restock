import bpy, math, sys
from mathutils import Vector
a=sys.argv[sys.argv.index('--')+1:]; out,W,H,S=a[0],int(a[1]),int(a[2]),int(a[3])
src=open('ship.py').read(); bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene; col=sc.collection
i=src.index('def lin(c)'); j=src.index('HULL=wood'); exec(src[i:j]); k=src.index('def mesh('); l=src.index('# ---- hull'); exec(src[k:l])
GOLD=mat('g',(.72,.46,.15),.27,1); DK=mat('d',(.30,.17,.05),.42,1); IRON=mat('i',(.045,.04,.036),.4,.9)
w,h=.63,.88    # half sizes of the opening (card 63 x 88)
def rr(o,r,n=10):
    X,Y=w+o,h+o; pts=[]
    for cx,cy,a0 in((X-r,Y-r,0),(-X+r,Y-r,90),(-X+r,-Y+r,180),(X-r,-Y+r,270)):
        for t in range(n+1):
            th=math.radians(a0+90*t/n); pts.append((cx+r*math.cos(th),0,cy+r*math.sin(th)))
    return pts
def dense(p,step):
    q=[];p=p+[p[0]]
    for u,v in zip(p,p[1:]):
        u,v=Vector(u),Vector(v); n=max(1,int((v-u).length/step)); q+=[u.lerp(v,t/n) for t in range(n)]
    return q
tube(rr(.035,.06),.035,GOLD,True); tube(rr(.10,.10),.055,DK,True); tube(rr(.185,.15),.042,GOLD,True)
# rope laid between the two rails: two strands wound round the path
P=dense(rr(.115,.11),.012); N=len(P); turns=88
for ph in(0,math.pi):
    q=[]
    for t,p in enumerate(P):
        d=(P[(t+1)%N]-P[t-1]).normalized(); s=Vector((d.z,0,-d.x)); an=2*math.pi*turns*t/N+ph; q.append(tuple(p+s*.026*math.cos(an)+Vector((0,-.045-.026*math.sin(an),0))))
    tube(q,.027,GOLD,True)
# scrolls at the corners
for sx in(-1,1):
    for sz in(-1,1):
        c=Vector((sx*(w+.17),-.06,sz*(h+.17)))
        tube([tuple(c+Vector((sx*(.15*(1-t/40))*math.cos(t*.27+.4),0,sz*(.15*(1-t/40))*math.sin(t*.27+.4)))) for t in range(38)],.030,GOLD)
        bpy.ops.mesh.primitive_uv_sphere_add(radius=.045,location=c+Vector((0,-.02,0))); bpy.context.object.data.materials.append(GOLD); bpy.ops.object.shade_smooth()
# the wheel, bottom centre
cz=-(h+.19); bpy.ops.mesh.primitive_cylinder_add(radius=.205,depth=.09,location=(0,-.07,cz),rotation=(math.pi/2,0,0),vertices=64); o=bpy.context.object; o.data.materials.append(IRON); b=o.modifiers.new('b','BEVEL'); b.width=.02; b.segments=3
def ring(R,r): tube([(R*math.cos(t*math.pi/32),-.13,cz+R*math.sin(t*math.pi/32)) for t in range(64)],r,GOLD,True)
ring(.205,.022); ring(.125,.018); ring(.04,.016)
for t in range(8):
    c_,s_=math.cos(t*math.pi/4+math.pi/8),math.sin(t*math.pi/4+math.pi/8); rod((.04*c_,-.13,cz+.04*s_),(.168*c_,-.13,cz+.168*s_),.012,GOLD)
wd=bpy.data.worlds.new('w'); sc.world=wd; wd.use_nodes=True; nt=wd.node_tree; bg=nt.nodes['Background']; tc=nt.nodes.new('ShaderNodeTexCoord'); se=nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['Generated'],se.inputs[0]); cr=nt.nodes.new('ShaderNodeValToRGB'); cr.color_ramp.elements[0].color=(.01,.012,.018,1); cr.color_ramp.elements[1].color=(.42,.38,.32,1); nt.links.new(se.outputs[2],cr.inputs[0]); nt.links.new(cr.outputs[0],bg.inputs[0])
def area(loc,e,s,c):
    l=bpy.data.lights.new('a','AREA'); l.energy=e; l.size=s; l.color=c; o=bpy.data.objects.new('a',l); o.location=loc; o.rotation_euler=(Vector((0,0,0))-o.location).to_track_quat('-Z','Y').to_euler(); col.objects.link(o)
area((-3,-3.5,3.5),190,1.6,(1,.88,.7)); area((3.5,-3,-1),45,2,(.6,.75,1)); area((0,-2,-4),30,2,(1,.7,.4))
cam=bpy.data.cameras.new('c'); cam.type='ORTHO'; cam.ortho_scale=2.62; co=bpy.data.objects.new('c',cam); col.objects.link(co); sc.camera=co; co.location=(0,-6,-.05); co.rotation_euler=(math.pi/2,0,0)
sc.render.engine='CYCLES'; sc.cycles.samples=S; sc.cycles.use_denoising=True; sc.render.film_transparent=True; sc.render.resolution_x=W; sc.render.resolution_y=H; sc.view_settings.view_transform='AgX'; sc.view_settings.look='AgX - Medium High Contrast'; sc.view_settings.exposure=.4
sc.render.image_settings.color_mode='RGBA'; sc.render.filepath=out; bpy.ops.render.render(write_still=True)
