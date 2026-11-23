import type { OdrazApp } from './registry'
import { driveApp } from './drive'
import { photosApp } from './photos'

/** Every app the shell shows. One line per app; see docs/adding-an-app.md. */
export const apps: OdrazApp[] = [driveApp, photosApp]
