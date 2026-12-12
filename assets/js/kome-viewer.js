(() => {
  const section = document.querySelector('.product-media');
  if (!section) return;

  const gallery = section.querySelector('.product-gallery');
  const panel = section.querySelector('#kome-3d');
  const photoTab = section.querySelector('[data-media="photos"]');
  const modelTab = section.querySelector('[data-media="3d"]');
  const stage = panel.querySelector('.viewer-stage');
  const status = panel.querySelector('.viewer-status');
  const footer = panel.querySelector('.viewer-controls');
  const assets = new URL('../3d/', document.currentScript.src);

  let viewer;
  let loading;

  function loadScript(name) {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = new URL(name, assets).href;
      script.onload = () => resolve();
      script.onerror = () => {
        script.remove();
        reject(new Error("Le visuel n’a pas pu être chargé."));
      };
      document.head.append(script);
    });
  }

  function buildView(api, renderer, model) {
    const scene = new api.Scene();
    const camera = new api.PerspectiveCamera(33, 1, 0.02, 80);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = api.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.24;

    const room = new api.RoomEnvironment();
    const pmrem = new api.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(room, 0.04).texture;
    scene.environmentIntensity = 1.08;
    room.dispose();
    pmrem.dispose();

    const key = new api.DirectionalLight(0xfff0e2, 1.65);
    key.position.set(-3, 5, 5);
    scene.add(key);
    const fill = new api.DirectionalLight(0xdbe8ff, 0.65);
    fill.position.set(3, -3, 2);
    scene.add(fill);

    const bounds = new api.Box3().setFromObject(model);
    const center = bounds.getCenter(new api.Vector3());
    const size = bounds.getSize(new api.Vector3());
    const scale = 2.4 / Math.max(size.x, size.y, size.z);
    const cooker = new api.Group();
    model.position.sub(center);
    cooker.add(model);
    cooker.scale.setScalar(scale);
    scene.add(cooker);

    const canvas = renderer.domElement;
    canvas.tabIndex = 0;
    canvas.setAttribute('aria-label', 'Cuiseur KOME en 3D. Utilisez les flèches pour tourner, et les touches plus et moins pour zoomer.');
    canvas.setAttribute('aria-describedby', 'kome-viewer-help');

    const controls = new api.OrbitControls(camera, canvas);
    controls.enablePan = false;
    controls.rotateSpeed = 0.65;
    controls.minPolarAngle = 0.015;
    controls.maxPolarAngle = Math.PI - 0.015;
    controls.touches.TWO = api.TOUCH.DOLLY_PAN;
    controls.minDistance = 3.25;
    controls.maxDistance = 12;
    // Keep wheel scrolling available on the product page. Zoom by pinching or using the buttons.
    canvas.addEventListener('wheel', (event) => event.stopImmediatePropagation(), { capture: true, passive: true });

    const currentOrbit = new api.Spherical();
    const initialDirection = new api.Vector3(0.39, 0.31, 0.88).normalize();

    function draw() {
      if (!panel.hidden) renderer.render(scene, camera);
    }

    function reset() {
      const distance = 6.05 * Math.max(1, 0.86 / camera.aspect);
      camera.position.copy(initialDirection).multiplyScalar(distance);
      controls.update();
      draw();
    }

    function resize() {
      const width = stage.clientWidth;
      const height = stage.clientHeight;
      if (!width || !height) return;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      draw();
    }

    function zoom(factor) {
      const distance = api.MathUtils.clamp(
        camera.position.length() * factor, controls.minDistance, controls.maxDistance
      );
      camera.position.setLength(distance);
      controls.update();
    }

    canvas.addEventListener('keydown', (event) => {
      const step = Math.PI / 12;
      currentOrbit.setFromVector3(camera.position);
      switch (event.key) {
        case 'ArrowLeft': currentOrbit.theta -= step; break;
        case 'ArrowRight': currentOrbit.theta += step; break;
        case 'ArrowUp': currentOrbit.phi -= step; break;
        case 'ArrowDown': currentOrbit.phi += step; break;
        case '+':
        case '=': event.preventDefault(); zoom(0.85); return;
        case '-': event.preventDefault(); zoom(1.18); return;
        case 'Home': event.preventDefault(); reset(); return;
        default: return;
      }
      event.preventDefault();
      currentOrbit.phi = api.MathUtils.clamp(currentOrbit.phi, controls.minPolarAngle, controls.maxPolarAngle);
      camera.position.setFromSpherical(currentOrbit);
      controls.update();
    });

    panel.querySelector('[data-view="closer"]').addEventListener('click', () => zoom(0.85));
    panel.querySelector('[data-view="farther"]').addEventListener('click', () => zoom(1.18));
    panel.querySelector('[data-view="reset"]').addEventListener('click', reset);

    controls.addEventListener('change', draw);
    new ResizeObserver(resize).observe(stage);
    stage.append(canvas);
    resize();
    reset();
    return { resize };
  }

  async function loadViewer() {
    if (!window.Kome3D) await loadScript('runtime.js');
    const api = window.Kome3D;
    const renderer = new api.WebGLRenderer({ antialias: true, alpha: true });

    try {
      if (!window.KomeModelData) await loadScript('kome-model.js');
      const encoded = window.KomeModelData;
      const bytes = typeof Uint8Array.fromBase64 === 'function'
        ? Uint8Array.fromBase64(encoded)
        : Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
      const data = api.gunzipSync(bytes);
      const model = await new api.GLTFLoader().parseAsync(data.buffer, '');
      viewer = buildView(api, renderer, model.scene);
      delete window.KomeModelData;
      status.textContent = '';
      footer.hidden = false;
    } catch (error) {
      renderer.dispose();
      throw error;
    }
  }

  function selectMedia(showModel) {
    photoTab.setAttribute('aria-pressed', String(!showModel));
    modelTab.setAttribute('aria-pressed', String(showModel));
    gallery.hidden = showModel;
    panel.hidden = !showModel;

    if (!showModel) return;
    if (viewer) {
      viewer.resize();
      return;
    }
    if (!loading) {
      status.textContent = 'Chargement du modèle 3D…';
      loading = loadViewer()
        .catch(() => {
          status.textContent = 'La vue 3D est indisponible sur ce navigateur. Les photos restent accessibles.';
        })
        .finally(() => { loading = null; });
    }
  }

  photoTab.addEventListener('click', () => selectMedia(false));
  modelTab.addEventListener('click', () => selectMedia(true));
})();
