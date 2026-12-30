let supportPromise
let projectPromise

export async function decompress(path) {
  const response = await fetch(new URL(path, import.meta.url))
  if (!response.ok) throw Error(`Unable to load compiler asset ${path} (${response.status}).`)
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

async function loadJSON(name) {
  return JSON.parse(new TextDecoder().decode(await decompress(name)))
}

export function loadSupport() {
  return supportPromise ??= loadJSON('support.json.gz').catch(error => {
    supportPromise = undefined
    throw error
  })
}

export function loadProjectAssets() {
  return projectPromise ??= Promise.all([loadSupport(), loadJSON('project-extras.json.gz')])
    .then(([support, extras]) => ({
      ...Object.fromEntries(Object.entries(support).filter(([name]) => name.startsWith('hal/'))
        .map(([name, text]) => [name.slice(4), text])), ...extras,
    })).catch(error => {
      projectPromise = undefined
      throw error
    })
}
