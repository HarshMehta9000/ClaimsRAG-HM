"use client";

import { useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls, QuadraticBezierLine, Html } from "@react-three/drei";
import * as THREE from "three";
import { EMBEDDED, DEPT_CENTERS, DEPT_COLORS } from "@/lib/claims";

type V3 = [number, number, number];

function bezierPoint(p0: THREE.Vector3, p1: THREE.Vector3, p2: THREE.Vector3, t: number, out: THREE.Vector3) {
  const u = 1 - t;
  out.set(0, 0, 0)
    .addScaledVector(p0, u * u)
    .addScaledVector(p1, 2 * u * t)
    .addScaledVector(p2, t * t);
}

/* Expanding radar shockwave from the query point. */
function Radar({ pos }: { pos: V3 }) {
  const a = useRef<THREE.Mesh>(null);
  const b = useRef<THREE.Mesh>(null);
  useFrame(() => {
    const t = (performance.now() % 2600) / 2600;
    for (const [ref, off] of [[a, 0], [b, 0.5]] as const) {
      if (!ref.current) continue;
      const tt = (t + off) % 1;
      const s = 0.3 + tt * 3.4;
      ref.current.scale.set(s, s, s);
      (ref.current.material as THREE.MeshBasicMaterial).opacity = 0.5 * (1 - tt);
    }
  });
  return (
    <group position={pos} rotation={[Math.PI / 2, 0, 0]}>
      <mesh ref={a}>
        <ringGeometry args={[0.9, 1.0, 48]} />
        <meshBasicMaterial color="#22d3ee" transparent side={THREE.DoubleSide} />
      </mesh>
      <mesh ref={b}>
        <ringGeometry args={[0.9, 1.0, 48]} />
        <meshBasicMaterial color="#5eead4" transparent side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

/* A dot travelling along the retrieval arc from query to a hit. */
function Pulse({ p0, p1, p2, delay }: { p0: THREE.Vector3; p1: THREE.Vector3; p2: THREE.Vector3; delay: number }) {
  const ref = useRef<THREE.Mesh>(null);
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    if (!ref.current) return;
    const t = ((performance.now() / 1400 + delay) % 1);
    bezierPoint(p0, p1, p2, t, v);
    ref.current.position.copy(v);
    const s = 0.6 + Math.sin(t * Math.PI) * 0.7;
    ref.current.scale.setScalar(s * 0.09);
  });
  return (
    <mesh ref={ref}>
      <sphereGeometry args={[1, 10, 10]} />
      <meshBasicMaterial color="#eafffb" />
    </mesh>
  );
}

function QueryReticle({ pos }: { pos: V3 }) {
  const ref = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (ref.current) ref.current.rotation.z += dt * 0.9;
  });
  return (
    <group position={pos}>
      <mesh>
        <octahedronGeometry args={[0.2, 0]} />
        <meshStandardMaterial color="#ffffff" emissive="#22d3ee" emissiveIntensity={2} />
      </mesh>
      <group ref={ref}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.42, 0.012, 8, 40]} />
          <meshBasicMaterial color="#7dd3fc" />
        </mesh>
      </group>
    </group>
  );
}

function Scene({ queryPos, retrieved }: { queryPos: V3; retrieved: number[] }) {
  const retrievedSet = useMemo(() => new Set(retrieved), [retrieved]);
  const nodeGeo = useMemo(() => new THREE.SphereGeometry(0.05, 10, 10), []);
  const hitGeo = useMemo(() => new THREE.SphereGeometry(0.12, 16, 16), []);

  const mats = useMemo(() => {
    const m: Record<string, THREE.MeshStandardMaterial> = {};
    for (const [d, c] of Object.entries(DEPT_COLORS)) {
      m[d] = new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.25, transparent: true, opacity: 0.42 });
    }
    return m;
  }, []);
  const hitMats = useMemo(() => {
    const m: Record<string, THREE.MeshStandardMaterial> = {};
    for (const [d, c] of Object.entries(DEPT_COLORS)) {
      m[d] = new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1.4 });
    }
    return m;
  }, []);

  const qv = useMemo(() => new THREE.Vector3(...queryPos), [queryPos]);
  const arcs = useMemo(() => {
    return retrieved.map((i) => {
      const end = new THREE.Vector3(...EMBEDDED[i].pos);
      const mid = qv.clone().add(end).multiplyScalar(0.5);
      mid.y += 1.4 + qv.distanceTo(end) * 0.12;
      return { p0: qv.clone(), p1: mid, p2: end };
    });
  }, [retrieved, qv]);

  return (
    <>
      <ambientLight intensity={0.75} />
      <pointLight position={[8, 10, 8]} intensity={0.7} />
      <pointLight position={[-8, -6, -4]} intensity={0.3} color="#22d3ee" />
      <OrbitControls enablePan={false} enableDamping dampingFactor={0.08} autoRotate autoRotateSpeed={0.55} minDistance={8} maxDistance={22} />

      <gridHelper args={[26, 26, "#0f2730", "#0b1a20"]} position={[0, -4.6, 0]} />

      {EMBEDDED.map((e, i) =>
        retrievedSet.has(i) ? null : (
          <mesh key={i} geometry={nodeGeo} material={mats[e.claim.dept]} position={e.pos} />
        ),
      )}

      {retrieved.map((i) => (
        <mesh key={`h-${i}`} geometry={hitGeo} material={hitMats[EMBEDDED[i].claim.dept]} position={EMBEDDED[i].pos} />
      ))}

      {arcs.map((a, i) => (
        <group key={`arc-${i}`}>
          <QuadraticBezierLine start={a.p0.toArray()} end={a.p2.toArray()} mid={a.p1.toArray()} color="#22d3ee" lineWidth={1.3} transparent opacity={0.55} />
          <Pulse p0={a.p0} p1={a.p1} p2={a.p2} delay={i * 0.22} />
        </group>
      ))}

      <QueryReticle pos={queryPos} />
      <Radar pos={queryPos} />

      {Object.entries(DEPT_CENTERS).map(([d, c]) => (
        <Html key={d} position={[c[0], c[1] + 2.1, c[2]]} center style={{ pointerEvents: "none" }}>
          <div
            style={{
              fontSize: 10, fontWeight: 600, color: DEPT_COLORS[d], fontFamily: "var(--font-mono)",
              background: "rgba(5,8,11,0.7)", padding: "2px 7px", borderRadius: 999, whiteSpace: "nowrap",
              backdropFilter: "blur(3px)", border: `1px solid ${DEPT_COLORS[d]}55`,
            }}
          >
            {d}
          </div>
        </Html>
      ))}
    </>
  );
}

export default function VectorScene({ queryPos, retrieved }: { queryPos: V3; retrieved: number[] }) {
  return (
    <Canvas camera={{ position: [0, 3, 15], fov: 46 }} dpr={[1, 2]}>
      <color attach="background" args={["#04070a"]} />
      <fog attach="fog" args={["#04070a", 16, 30]} />
      <Scene queryPos={queryPos} retrieved={retrieved} />
    </Canvas>
  );
}
