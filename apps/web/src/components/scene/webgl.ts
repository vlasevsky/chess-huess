/**
 * Проверка WebGL до монтирования сцены: если браузер не даёт контекст
 * (WebGL выключен, нет драйвера, чёрный список GPU), показываем 2D-доску.
 */
export function hasWebGL(doc: Document = document): boolean {
  try {
    const canvas = doc.createElement('canvas');
    const gl = (canvas.getContext('webgl2') ?? canvas.getContext('webgl')) as WebGLRenderingContext | null;
    if (!gl) return false;
    // Пробный контекст сразу отдаём: у браузера лимит живых WebGL-контекстов.
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

/** Почему сцена не показана: WebGL недоступен изначально или контекст упал по ходу. */
export type SceneProblem = 'unsupported' | 'lost';

let cached: boolean | undefined;

/** hasWebGL с кэшем: проверка создаёт контекст, делаем её один раз за загрузку страницы. */
export function webglSupported(): boolean {
  cached ??= hasWebGL();
  return cached;
}
