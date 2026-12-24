import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'

const moduleId = 'fe-drawdb'

export default defineConfig(async ({ command }) => {
  const plugins = [react()]
  if (
    command === 'serve' &&
    process.env.CZZ_LOCALOPS_ROOT &&
    process.env.CZZ_LOCALOPS_MODULE_ID === moduleId
  ) {
    const kit = await import(/* @vite-ignore */ pathToFileURL(join(process.env.CZZ_LOCALOPS_ROOT,'_kit/editor-vite.mjs')).href)
    plugins.push(kit.editorPlugin({ id: 'fe-drawdb', root: process.cwd() }))
  }
  return {
    plugins,
  }
})
