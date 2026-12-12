"""Bake reduced overview meshes from the reviewed close-ups with Blender 4.5.
blender -b -P archipelago.py -- frontend/src/asset-lab/models
Keep axes and origin intact so the camera can travel between levels.
"""
import bpy
import sys
from pathlib import Path
from mathutils import Matrix

out=Path(sys.argv[sys.argv.index('--')+1])


def load(stem):
    before=set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(out/(stem+'.glb')))
    return [o for o in bpy.data.objects if o not in before and o.type=='MESH']


def offset(x,y,z):
    return Matrix.Translation((x,-z,y))


def build(stem,subject=None):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    land=load(stem)
    objects=[]
    for o in land:
        if o.name in ('Seeds','Breeze','Mist','Ford'):continue
        objects.append((o,.29 if o.name!='Woodland' else .38))
    if subject:
        whale=subject=='L01'
        matrix=offset(.39,1.32 if whale else 1.39,-1.28)@Matrix.Rotation(.18 if whale else -.16,4,'Z')
        for o in load(subject+'-far'):
            if o.name in ('Starlight','Droplets','PageLeft','PageRight'):continue
            local=Matrix.Identity(4)
            if o.name.startswith('Fin'):
                s=1 if o.name=='FinNear' else -1
                local=offset(-.48,2.498,.09+s*1.09)@Matrix.Rotation(.22*s,4,'X')
            if o.name=='Whale':local=offset(0,.118,0)
            o.matrix_world=matrix@local@o.matrix_world
            objects.append((o,.52))
    bpy.ops.object.select_all(action='DESELECT')
    mat=land[0].data.materials[0]
    for o,ratio in objects:
        o.data.materials.clear()
        o.data.materials.append(mat)
        bpy.context.view_layer.objects.active=o
        o.select_set(True)
        mod=o.modifiers.new('Distant silhouette','DECIMATE')
        mod.ratio=ratio
        mod.use_collapse_triangulate=True
        bpy.ops.object.modifier_apply(modifier=mod.name)
    if len(objects)>1:bpy.ops.object.join()
    obj=bpy.context.object
    obj.data.validate(clean_customdata=False)
    assert not obj.data.validate(clean_customdata=False)
    obj.name='Overview'
    key=subject or stem
    print('LOD',key,len(obj.data.polygons),flush=True)
    bpy.ops.export_scene.gltf(filepath=str(out/('atlas-'+key+'.glb')),use_selection=True,
       export_format='GLB',export_vertex_color='ACTIVE',export_normals=False,export_animations=False)


for land in ('fjord','mesa','grove'):build(land)
for subject in ('L01','L02'):build('grove',subject)
