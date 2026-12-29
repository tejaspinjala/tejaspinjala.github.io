"""Slims the head for the web. Run inside Blender:
blender -b --factory-startup --python tools/me_bake.py -- <work folder>"""
import bpy, numpy as np, sys
W = sys.argv[sys.argv.index('--') + 1]; bpy.ops.wm.read_factory_settings(use_empty=True)
for name, tris in (('head', 9000), ('cap', 1600)):
    d = np.load(f'{W}/{name}.npz'); me = bpy.data.meshes.new(name); me.from_pydata(d['v'].tolist(), [], d['t'].tolist()); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o; o.select_set(True); m = o.modifiers.new('d', 'DECIMATE'); m.ratio = tris / len(d['t']); bpy.ops.object.modifier_apply(modifier='d')
    me = o.data; me.calc_loop_triangles(); L = np.array([t.loops for t in me.loop_triangles]); vi = np.array([l.vertex_index for l in me.loops]); co = np.array([v.co for v in me.vertices]);
    np.savez(f'{W}/{name}_low.npz', v=co[vi], t=L); print(name, len(L), 'tris'); o.select_set(False)
