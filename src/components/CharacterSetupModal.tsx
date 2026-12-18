import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { DIFFICULTY_INFO, PROTAGONISTS } from '../data/worldCatalog';
import { animateHumanoid, ArticulatedHumanoid, createHumanoidMesh } from '../engine/EntityModels';
import { CharacterCustomization, DifficultyMode, StoryGenre } from '../types/game';

interface Props {
  onCancel: () => void;
  onConfirm: (data: {
    character: CharacterCustomization;
    difficulty: DifficultyMode;
    genre: StoryGenre;
  }) => void;
}

const SKIN_TONES = ['#f0cbb0', '#e8bea0', '#c89472', '#9e6b4a', '#6e452d'];
const HAIR_COLORS = ['#191716', '#3d251b', '#69442a', '#b58d52', '#cbd5e1', '#7f1d1d'];
const JACKET_COLORS = ['#7c2d2d', '#35483a', '#253952', '#3d3454', '#78350f', '#334155'];
const PANTS_COLORS = ['#1e222b', '#2b2a29', '#273447', '#3f352c'];

export const CharacterSetupModal: React.FC<Props> = ({ onCancel, onConfirm }) => {
  const [step, setStep] = useState<'character' | 'difficulty'>('character');
  const [presetId, setPresetId] = useState(PROTAGONISTS[0].id);
  const [name, setName] = useState(PROTAGONISTS[0].name);
  const [gender, setGender] = useState<'female' | 'male'>(PROTAGONISTS[0].gender);
  const [skinTone, setSkinTone] = useState(PROTAGONISTS[0].skinTone);
  const [hairStyle, setHairStyle] = useState<CharacterCustomization['hairStyle']>(PROTAGONISTS[0].hairStyle);
  const [hairColor, setHairColor] = useState(PROTAGONISTS[0].hairColor);
  const [jacketColor, setJacketColor] = useState(PROTAGONISTS[0].jacketColor);
  const [pantsColor, setPantsColor] = useState(PROTAGONISTS[0].pantsColor);
  const [outfitStyle, setOutfitStyle] = useState<CharacterCustomization['outfitStyle']>(PROTAGONISTS[0].outfitStyle);
  const [backpackStyle, setBackpackStyle] = useState<CharacterCustomization['backpackStyle']>('rucksack');
  const [difficulty, setDifficulty] = useState<DifficultyMode>('survivor');
  const [genre, setGenre] = useState<StoryGenre>('apocalypse');

  const previewMountRef = useRef<HTMLDivElement | null>(null);
  const rigRef = useRef<ArticulatedHumanoid | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);

  const selectPreset = (id: string) => {
    const p = PROTAGONISTS.find((x) => x.id === id) || PROTAGONISTS[0];
    setPresetId(p.id);
    setName(p.name);
    setGender(p.gender);
    setSkinTone(p.skinTone);
    setHairStyle(p.hairStyle);
    setHairColor(p.hairColor);
    setJacketColor(p.jacketColor);
    setPantsColor(p.pantsColor);
    setOutfitStyle(p.outfitStyle);
  };

  useEffect(() => {
    const mount = previewMountRef.current;
    if (!mount) return;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(mount.clientWidth || 260, mount.clientHeight || 320);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    sceneRef.current = scene;
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(36, (mount.clientWidth || 260) / Math.max(1, mount.clientHeight || 320), 0.1, 30);
    camera.position.set(0, 1.35, 3.6);
    camera.lookAt(0, 1.0, 0);

    const hemi = new THREE.HemisphereLight(0xcbd5e1, 0x1e293b, 0.9);
    const key = new THREE.DirectionalLight(0xffe4bd, 1.6);
    key.position.set(2.5, 4, 3);
    const rim = new THREE.DirectionalLight(0x60a5fa, 0.8);
    rim.position.set(-2.5, 2.5, -2.5);
    scene.add(hemi, key, rim);

    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.85, 0.95, 0.12, 24),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.5, metalness: 0.4 })
    );
    pedestal.position.y = -0.06;
    scene.add(pedestal);

    let raf = 0;
    const clock = new THREE.Clock();
    const tick = () => {
      const t = clock.getElapsedTime();
      if (rigRef.current) {
        rigRef.current.root.rotation.y = Math.sin(t * 0.55) * 0.65;
        animateHumanoid(rigRef.current, { speed: 0, time: t, stance: 'stand' });
      }
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
    };
  }, []);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    if (rigRef.current) scene.remove(rigRef.current.root);
    const rig = createHumanoidMesh({
      gender,
      skinTone,
      hairStyle,
      hairColor,
      jacketColor,
      pantsColor,
      outfitStyle,
      backpackStyle,
    });
    rigRef.current = rig;
    scene.add(rig.root);
  }, [gender, skinTone, hairStyle, hairColor, jacketColor, pantsColor, outfitStyle, backpackStyle]);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#06080d]/90 p-4 overflow-y-auto">
      <div className="w-full max-w-4xl rounded-xl border border-slate-700/70 bg-[#0d121b] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <div>
            <h2 className="font-display text-xl font-bold tracking-wide text-slate-100">
              {step === 'character' ? 'Survivor Identity & Appearance' : 'World Genre & Difficulty'}
            </h2>
            <p className="text-xs text-slate-400">
              One-time setup for this world slot · Saved appearance persists across every biome and outfit
            </p>
          </div>
          <button
            onClick={onCancel}
            className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            Back to Menu
          </button>
        </div>

        {step === 'character' ? (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 p-6">
            <div className="md:col-span-5 flex flex-col items-center">
              <div
                ref={previewMountRef}
                className="w-full h-72 rounded-lg border border-slate-800 bg-gradient-to-b from-slate-900 to-[#080b12]"
              />
              <div className="mt-3 grid grid-cols-2 gap-2 w-full">
                {PROTAGONISTS.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => selectPreset(p.id)}
                    className={`rounded-lg border px-3 py-2 text-left transition ${
                      presetId === p.id
                        ? 'border-amber-500/80 bg-amber-500/10 text-amber-200'
                        : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="text-xs font-semibold truncate">{p.name}</div>
                    <div className="text-[11px] text-slate-400 truncate">{p.title}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="md:col-span-7 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="block text-xs font-medium text-slate-400 mb-1">Survivor Name</span>
                  <input
                    type="text"
                    maxLength={28}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-amber-500 focus:outline-none"
                  />
                </label>

                <div>
                  <span className="block text-xs font-medium text-slate-400 mb-1">Body Build</span>
                  <div className="grid grid-cols-2 gap-2">
                    {(['female', 'male'] as const).map((g) => (
                      <button
                        key={g}
                        onClick={() => setGender(g)}
                        className={`rounded-lg border py-2 text-xs font-semibold capitalize ${
                          gender === g
                            ? 'border-amber-500 bg-amber-500/15 text-amber-200'
                            : 'border-slate-700 bg-slate-900 text-slate-300'
                        }`}
                      >
                        {g}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <span className="block text-xs font-medium text-slate-400 mb-1">Hair Style</span>
                  <select
                    value={hairStyle}
                    onChange={(e) => setHairStyle(e.target.value as CharacterCustomization['hairStyle'])}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100"
                  >
                    <option value="short">Short Tapered</option>
                    <option value="tousled">Tousled Ranger</option>
                    <option value="shoulder">Shoulder Layered</option>
                    <option value="ponytail">Field Ponytail</option>
                    <option value="braid">Woven Braid</option>
                  </select>
                </div>

                <div>
                  <span className="block text-xs font-medium text-slate-400 mb-1">Outfit & Gear</span>
                  <select
                    value={outfitStyle}
                    onChange={(e) => setOutfitStyle(e.target.value as CharacterCustomization['outfitStyle'])}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100"
                  >
                    <option value="survivor_jacket">Survivor Leather Jacket</option>
                    <option value="tactical_coat">Tactical Recon Coat</option>
                    <option value="ranger_vest">Ranger Utility Vest</option>
                    <option value="warden_cloak">Warden Armored Mantle</option>
                  </select>
                </div>
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-400 mb-1.5">Complexion</span>
                <div className="flex gap-2">
                  {SKIN_TONES.map((c) => (
                    <button
                      key={c}
                      onClick={() => setSkinTone(c)}
                      style={{ backgroundColor: c }}
                      className={`h-7 w-7 rounded-full border-2 ${
                        skinTone === c ? 'border-amber-400 scale-110' : 'border-slate-700'
                      }`}
                      aria-label={`Skin tone ${c}`}
                    />
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <span className="block text-xs font-medium text-slate-400 mb-1.5">Hair Color</span>
                  <div className="flex flex-wrap gap-1.5">
                    {HAIR_COLORS.map((c) => (
                      <button
                        key={c}
                        onClick={() => setHairColor(c)}
                        style={{ backgroundColor: c }}
                        className={`h-6 w-6 rounded-full border-2 ${
                          hairColor === c ? 'border-amber-400' : 'border-slate-700'
                        }`}
                      />
                    ))}
                  </div>
                </div>
                <div>
                  <span className="block text-xs font-medium text-slate-400 mb-1.5">Jacket Color</span>
                  <div className="flex flex-wrap gap-1.5">
                    {JACKET_COLORS.map((c) => (
                      <button
                        key={c}
                        onClick={() => setJacketColor(c)}
                        style={{ backgroundColor: c }}
                        className={`h-6 w-6 rounded-full border-2 ${
                          jacketColor === c ? 'border-amber-400' : 'border-slate-700'
                        }`}
                      />
                    ))}
                  </div>
                </div>
                <div>
                  <span className="block text-xs font-medium text-slate-400 mb-1.5">Trousers & Pack</span>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {PANTS_COLORS.map((c) => (
                      <button
                        key={c}
                        onClick={() => setPantsColor(c)}
                        style={{ backgroundColor: c }}
                        className={`h-6 w-6 rounded-full border-2 ${
                          pantsColor === c ? 'border-amber-400' : 'border-slate-700'
                        }`}
                      />
                    ))}
                  </div>
                  <select
                    value={backpackStyle}
                    onChange={(e) => setBackpackStyle(e.target.value as CharacterCustomization['backpackStyle'])}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200"
                  >
                    <option value="rucksack">Survivor Rucksack</option>
                    <option value="military_pack">Military Field Pack</option>
                    <option value="sling">Scout Sling</option>
                    <option value="none">No Pack</option>
                  </select>
                </div>
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  onClick={() => setStep('difficulty')}
                  className="rounded-lg bg-amber-600 hover:bg-amber-500 px-6 py-2.5 text-sm font-semibold text-slate-950 transition"
                >
                  Next: Choose World & Difficulty
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-6 space-y-6">
            <div>
              <span className="block text-xs font-medium text-slate-400 mb-2">World Story Genre</span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  onClick={() => setGenre('apocalypse')}
                  className={`rounded-xl border p-4 text-left transition ${
                    genre === 'apocalypse'
                      ? 'border-amber-500 bg-amber-500/10'
                      : 'border-slate-800 bg-slate-900/70 hover:border-slate-700'
                  }`}
                >
                  <div className="text-sm font-bold text-slate-100">Outbreak Apocalypse</div>
                  <p className="mt-1 text-xs text-slate-400">
                    Seamless cities, hospitals, military bunkers, gas stations, vehicles, and Project Zomboid-style survival.
                  </p>
                </button>
                <button
                  onClick={() => setGenre('medieval')}
                  className={`rounded-xl border p-4 text-left transition ${
                    genre === 'medieval'
                      ? 'border-amber-500 bg-amber-500/10'
                      : 'border-slate-800 bg-slate-900/70 hover:border-slate-700'
                  }`}
                >
                  <div className="text-sm font-bold text-slate-100">Elderhollow Medieval Frontier</div>
                  <p className="mt-1 text-xs text-slate-400">
                    Stone keeps, taverns, steel blades, longbows, arcane grimoires, and risen knights across shadowed woods.
                  </p>
                </button>
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-400 mb-2">Survival Difficulty</span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(Object.keys(DIFFICULTY_INFO) as DifficultyMode[]).map((dKey) => {
                  const info = DIFFICULTY_INFO[dKey];
                  return (
                    <button
                      key={dKey}
                      onClick={() => setDifficulty(dKey)}
                      className={`rounded-xl border p-4 text-left transition ${
                        difficulty === dKey
                          ? 'border-amber-500 bg-amber-500/10'
                          : 'border-slate-800 bg-slate-900/70 hover:border-slate-700'
                      }`}
                    >
                      <div className="text-sm font-bold text-slate-100">{info.label}</div>
                      <p className="mt-1 text-xs text-slate-400">{info.summary}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-800">
              <button
                onClick={() => setStep('character')}
                className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
              >
                Back to Character
              </button>
              <button
                onClick={() =>
                  onConfirm({
                    character: {
                      protagonistId: presetId,
                      name: name.trim() || 'Survivor',
                      gender,
                      skinTone,
                      hairStyle,
                      hairColor,
                      jacketColor,
                      pantsColor,
                      outfitStyle,
                      backpackStyle,
                    },
                    difficulty,
                    genre,
                  })
                }
                className="rounded-lg bg-amber-600 hover:bg-amber-500 px-6 py-2.5 text-sm font-semibold text-slate-950 transition"
              >
                Enter NightFall: Worlds
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
