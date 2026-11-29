import type { Component } from 'vue'
import type { RouteRecordRaw } from 'vue-router'
import type { IconName } from '@/design/icons'

/**
 * What an app gives the shell. The shell knows nothing about files or photos: it renders the side panel from the
 * `nav` of every registered app, mounts their `routes`, and provides the top bar, accounts and theme.
 * Adding an app (Contacts, Calendar later) means one new folder under src/apps and one line in `apps` below.
 * See docs/adding-an-app.md.
 */
export interface NavItem {
  label: string
  /** A second line under the label, evaluated when drawn so it can follow the stores. */
  sub?: () => string
  to: string
  /** Names of routes (or path prefixes) that make this item the current one. */
  match?: (path: string, query: Record<string, unknown>) => boolean
}

export type NavEntry =
  | { kind: 'item'; id: string; label: string; icon: IconName; to: string; match?: NavItem['match']; indent?: boolean }
  | { kind: 'group'; id: string; label: string; icon: IconName; items: NavItem[] }

/** A card on the Settings page, contributed by an app. */
export interface SettingsSection {
  id: string
  component: () => Promise<{ default: Component }>
}

export interface OdrazApp {
  id: string
  name: string
  routes: RouteRecordRaw[]
  nav: NavEntry[]
  /** Cards for the Settings page (the shell lists every app's sections). */
  settings?: SettingsSection[]
  /** The app's default route, used when the shell has to pick somewhere to land. */
  home: string
}

export type { Component }
