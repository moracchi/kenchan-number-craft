import * as THREE from 'three';

/**
 * 画面右下に表示される「手に持っているブロック」の一人称3Dビュー
 * 専用シーンで depth をクリアして描画するため、壁にめり込みません。
 */
export class FirstPersonHand {
  constructor(aspect) {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(58, aspect, 0.05, 10);

    const hemi = new THREE.HemisphereLight('#FFFFFF', '#B8C8DC', 1.35);
    this.scene.add(hemi);

    const dir = new THREE.DirectionalLight('#FFFDF5', 1.15);
    dir.position.set(2, 4, 3);
    this.scene.add(dir);

    this.pivot = new THREE.Group();
    this.scene.add(this.pivot);

    const geo = new THREE.BoxGeometry(0.46, 0.46, 0.46);
    this.mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: '#E52521' }));
    this.pivot.add(this.mesh);

    this.basePos = new THREE.Vector3(0.76, -0.58, -1.18);
    this.baseRot = new THREE.Euler(0.18, -0.58, 0.06);

    this.swingProgress = 1; // 1 = 待機中, 0..1 = スイング中
    this.equipProgress = 1; // 1 = 装備完了, 0..1 = 持ち替え上昇中
    this.walkPhase = 0;
  }

  setAspect(aspect) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  setMaterial(material, triggerEquip = true) {
    if (material) {
      this.mesh.material = material;
    }
    if (triggerEquip) {
      this.equipProgress = 0;
    }
  }

  triggerSwing() {
    this.swingProgress = 0;
  }

  update(dt, moveRatio, isFlying) {
    const clampedDt = Math.min(dt, 0.05);

    if (this.swingProgress < 1) {
      this.swingProgress = Math.min(1, this.swingProgress + clampedDt * 5.8);
    }
    if (this.equipProgress < 1) {
      this.equipProgress = Math.min(1, this.equipProgress + clampedDt * 6.5);
    }

    if (!isFlying && moveRatio > 0.08) {
      this.walkPhase += clampedDt * 8.5 * moveRatio;
    }

    const swayX = !isFlying ? Math.cos(this.walkPhase) * 0.03 * moveRatio : 0;
    const swayY = !isFlying ? Math.abs(Math.sin(this.walkPhase)) * 0.035 * moveRatio : 0;

    // クリック時の手振り（マイクラ風の弧を描くスイング）
    const swing = Math.sin(this.swingProgress * Math.PI);
    // ブロック切替時の下から持ち上がる動き
    const equipDrop = (1 - this.equipProgress) * (1 - this.equipProgress) * 0.35;

    this.pivot.position.set(
      this.basePos.x + swayX - swing * 0.2,
      this.basePos.y - swayY - equipDrop - swing * 0.08,
      this.basePos.z - swing * 0.24
    );

    this.pivot.rotation.set(
      this.baseRot.x - swing * 0.85,
      this.baseRot.y + swing * 0.32,
      this.baseRot.z + swing * 0.35
    );
  }

  render(renderer) {
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
  }
}
