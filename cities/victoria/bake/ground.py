"""Takes senseless heights out of the ground grid: anything far below the sea or above every hill here gets the nearest good one."""
import sys, numpy as np
from scipy import ndimage
d = np.load(sys.argv[1]); bad = ~np.isfinite(d) | (d < -30) | (d > 900)
# what was read beside a hole is mixed with it, so its edge goes too
bad = ndimage.binary_dilation(bad, iterations=3)
if bad.any() and not bad.all(): i = ndimage.distance_transform_edt(bad, return_distances=False, return_indices=True); d = d[tuple(i)]
np.save(sys.argv[1], np.maximum(d, -5).astype('f4')); print(f'ground: {bad.mean():.2%} of the frame repaired; {d.min():.1f} to {d.max():.1f} m')
