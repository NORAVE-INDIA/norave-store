import { type InstancedMesh, Matrix4, Texture, Vector3 } from "three";
import { describe, expect, it } from "vitest";

import { leafMesh } from "./window-leaf";

const air = { room: new Texture(), x: 1, ground: -0.4, night: false, phone: false, quiet: false };
function leaves(mesh: InstancedMesh) {
  const one = new Matrix4();
  return Array.from({ length: mesh.count }, (_, i) => {
    mesh.getMatrixAt(i, one);
    return { at: new Vector3().setFromMatrixPosition(one), size: one.getMaxScaleOnAxis() };
  });
}

describe("the gold leaf (W3)", () => {
  it("starts from the same picture every time, and half as many when Mission Control picks Quiet", () => {
    const { mesh } = leafMesh("christmas", air);
    expect(leaves(leafMesh("christmas", air).mesh)).toEqual(leaves(mesh));
    expect(leafMesh("christmas", { ...air, quiet: true }).mesh.count).toBe(mesh.count / 2);
  });

  it("falls at night too, with fewer leaves", () => {
    const night = leafMesh("christmas", { ...air, night: true }).mesh.count;
    expect(night).toBeGreaterThan(50);
    expect(night).toBeLessThan(leafMesh("christmas", air).mesh.count);
  });

  it("falls and drifts without a leaf ever jumping while it can be seen", () => {
    const { mesh, move } = leafMesh("new_year", air);
    const first = leaves(mesh);
    let before = first;
    for (let i = 1; i <= 1500; i++) {
      move(i / 30, i / 100);
      const now = leaves(mesh);
      now.forEach((l, n) => {
        if (l.at.distanceTo(before[n].at) > 0.1) expect(Math.max(l.size, before[n].size)).toBeLessThan(0.02);
      });
      before = now;
    }
    expect(before.filter((l, n) => l.at.distanceTo(first[n].at) > 0.1).length).toBeGreaterThan(150);
  });
});
