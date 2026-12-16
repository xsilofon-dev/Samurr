# ⚔️ ASCII RONIN — 3D GLSL ASCII-Гра та Шейдер-рушій

Самостійний 3D-проєкт у браузері на базі **Three.js + WebGL + GLSL Post-Processing**, де кожен «піксель» 3D-сцени перетворюється на символ ASCII у реальному часі на відеокарті (60 FPS).

## Структура проєкту

```text
AsciiRonin/
├── index.html                 # Інтерфейс, панель налаштувань шейдера, Drag & Drop .GLB
├── vendor/                    # Локальний Three.js + GLTFLoader (працює офлайн)
└── src/
    ├── main.js                # Головний цикл, камера, керування, двопрохідний рендер
    ├── shaders/
    │   └── asciiShader.js     # Bitmap Font Atlas + GLSL шейдер (Sobel контури, палітри, 3D|ASCII)
    ├── world/
    │   └── cathedralScene.js  # Освітлення (Rim Light), готичний собор, огорожа, дерево, іскри
    └── entities/
        └── ronin.js           # 3D-самурай, рух, удар катаною + авто-імпорт .GLB/.GLTF
```

## Запуск локально

```bash
cd /home/lelik/Antygravity/AsciiRonin
python3 -m http.server 8090
```
Відкрийте у браузері: http://127.0.0.1:8090/

## Керування
- **`WASD` / Стрілки** — рух самурая
- **`Пробіл` або клік** — удар катаною
- **Тягнути мишею / Колесо** — обертання й зум камери
- **Drag & Drop `.glb` / `.gltf`** — тест власної 3D-моделі в ASCII-шейдері
