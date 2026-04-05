import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

import cls from './PanoramaViewer.module.css';

type SceneName = 'hallway' | 'study' | 'living' | 'bedroom' | 'bedroom-bathroom' | 'bathroom';

interface IHotSpot {
	position: THREE.Vector3;
	target: SceneName;
}

interface IInitialView {
	lon: number;
	lat: number;
}

interface IScene {
	texture: string;
	hotspots: IHotSpot[];
	initialView: IInitialView;
}

const scenes: Record<SceneName, IScene> = {
	hallway: {
		texture: '/hallway.jpg',
		hotspots: [
			{ position: new THREE.Vector3(0, 0, -270), target: 'living' },
			{ position: new THREE.Vector3(150, 0, 200), target: 'study' }
		],
		initialView: { lon: -70, lat: 0 }
	},
	study: {
		texture: '/study.jpg',
		hotspots: [
			{ position: new THREE.Vector3(260, 0, 130), target: 'hallway' }
		],
		initialView: { lon: 180, lat: 0 }
	},
	living: {
		texture: '/living.jpg',
		hotspots: [
			{ position: new THREE.Vector3(200, 0, -100), target: 'bedroom' }
		],
		initialView: { lon: -30, lat: 0 }
	},
	bedroom: {
		texture: '/bedroom.jpg',
		hotspots: [
			{ position: new THREE.Vector3(0, 0, 200), target: 'bedroom-bathroom' }
		],
		initialView: { lon: 90, lat: 0 }
	},
	'bedroom-bathroom': {
		texture: '/bedroom-bathroom.jpg',
		hotspots: [
			{ position: new THREE.Vector3(-200, 0, 20), target: 'bathroom' }
		],
		initialView: { lon: 180, lat: 0 }
	},
	bathroom: {
		texture: '/bathroom.jpg',
		hotspots: [],
		initialView: { lon: -30, lat: 0 }
	},
};

export const PanoramaViewer = () => {
	const [ isLoading, setIsLoading ] = useState<boolean>(false);
	const isLoadingRef = useRef<boolean>(false);
	const containerRef = useRef<HTMLDivElement | null>(null);

	const startLoading = () => {
		isLoadingRef.current = true;
		setIsLoading(true);
	};

	const stopLoading = () => {
		isLoadingRef.current = false;
		setIsLoading(false);
	};

	useEffect(() => {
		const container = containerRef.current;
		if (!container) return;

		const scene = new THREE.Scene();
		const camera = new THREE.PerspectiveCamera(
			75,
			container.clientWidth / container.clientHeight,
			1,
			1100
		);
		camera.position.set(0, 0, 0);

		const renderer = new THREE.WebGLRenderer();
		renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
		renderer.setSize(container.clientWidth, container.clientHeight);
		container.appendChild(renderer.domElement);

		// Углы обзора
		let lon = -70;
		let lat = 0;
		let isDragging = false;
		let pointerDownX = 0;
		let pointerDownY = 0;
		let lonStart = 0;
		let latStart = 0;

		const onPointerDown = (event: PointerEvent) => {
			isDragging = true;
			pointerDownX = event.clientX;
			pointerDownY = event.clientY;
			lonStart = lon;
			latStart = lat;
		};

		const onPointerMove = (event: PointerEvent) => {
			if (!isDragging) return;
			lon = (pointerDownX - event.clientX) * 0.1 + lonStart;
			lat = (event.clientY - pointerDownY) * 0.1 + latStart;
		};

		const onPointerUp = () => {
			isDragging = false;
		};

		container.addEventListener('pointerdown', onPointerDown);
		container.addEventListener('pointermove', onPointerMove);
		container.addEventListener('pointerup', onPointerUp);

		// Панорамы
		let currentMesh: THREE.Mesh | null = null;
		let hotspots: THREE.Mesh[] = [];

		const loadTextureAsync = (url: string): Promise<THREE.Texture> => {
			return new Promise((resolve, reject) => {
				new THREE.TextureLoader().load(
					url,
					(texture) => resolve(texture),
					undefined,
					(err) => reject(err)
				);
			});
		};

		const loadScene = async (sceneName: SceneName) => {
			if (isLoadingRef.current) return;

			startLoading();

			const { texture, hotspots: sceneHotspots, initialView } = scenes[sceneName];

			try {
				const tex = await loadTextureAsync(texture);

				// Очистка предыдущей сцены
				if (currentMesh) {
					scene.remove(currentMesh);
					currentMesh.geometry.dispose();
					(currentMesh.material as THREE.Material).dispose();
				}
				hotspots.forEach(h => scene.remove(h));
				hotspots = [];

				lon = initialView.lon;
				lat = initialView.lat;

				const geometry = new THREE.SphereGeometry(500, 60, 40);
				geometry.scale(-1, 1, 1);

				const material = new THREE.MeshBasicMaterial({ map: tex });
				const mesh = new THREE.Mesh(geometry, material);

				scene.add(mesh);
				currentMesh = mesh;

				// Хотспоты
				sceneHotspots.forEach(hs => {
					const hotspot = new THREE.Mesh(
						new THREE.SphereGeometry(10, 16, 16),
						new THREE.MeshBasicMaterial({ color: 0xff0000 })
					);

					hotspot.position.copy(hs.position);
					hotspot.userData.onClick = () => {
						// плавно наводим камеру на хотспот, потом меняем панораму
						loadScene(hs.target);
					};

					scene.add(hotspot);
					hotspots.push(hotspot);
				});
			} catch (e) {
				console.log(e)
			}

			stopLoading();
		};

		loadScene('hallway'); // стартовая панорама

		// Raycaster для кликов
		const raycaster = new THREE.Raycaster();
		const mouse = new THREE.Vector2();

		const onClick = (event: MouseEvent) => {
			const rect = renderer.domElement.getBoundingClientRect();
			mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
			mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

			raycaster.setFromCamera(mouse, camera);
			const intersects = raycaster.intersectObjects(hotspots);
			if (intersects.length > 0) {
				const obj = intersects[0].object;
				if (obj.userData.onClick) obj.userData.onClick();
			}
		};

		container.addEventListener('click', onClick);

		// Анимация
		let animationId: number;
		const animate = () => {
			animationId = requestAnimationFrame(animate);

			lat = Math.max(-85, Math.min(85, lat));
			const phi = THREE.MathUtils.degToRad(90 - lat);
			const theta = THREE.MathUtils.degToRad(lon);

			const x = 500 * Math.sin(phi) * Math.cos(theta);
			const y = 500 * Math.cos(phi);
			const z = 500 * Math.sin(phi) * Math.sin(theta);

			camera.lookAt(x, y, z);
			renderer.render(scene, camera);
		};
		animate();

		// Resize
		const handleResize = () => {
			const width = container.clientWidth;
			const height = container.clientHeight;
			camera.aspect = width / height;
			camera.updateProjectionMatrix();
			renderer.setSize(width, height);
		};
		window.addEventListener('resize', handleResize);

		// Cleanup
		return () => {
			cancelAnimationFrame(animationId);
			container.removeEventListener('pointerdown', onPointerDown);
			container.removeEventListener('pointermove', onPointerMove);
			container.removeEventListener('pointerup', onPointerUp);
			container.removeEventListener('click', onClick);
			window.removeEventListener('resize', handleResize);

			if (currentMesh) {
				scene.remove(currentMesh);
				currentMesh.geometry.dispose();
				(currentMesh.material as THREE.Material).dispose();
			}
			hotspots.forEach(h => scene.remove(h));

			renderer.dispose();
			container.innerHTML = '';
		};
	}, []);

	return (
		<div ref={containerRef} className={cls.container}>
			{isLoading && (<div className={cls.loading}>
				<div className={cls.loader}/>
			</div>)
			}
		</div>
	)
};