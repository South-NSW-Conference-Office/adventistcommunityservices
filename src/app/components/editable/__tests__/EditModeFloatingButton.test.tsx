import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '../../../../test/mocks/server'
import { AuthProvider, useAuth } from '../../../contexts/AuthContext'
import { EditModeProvider } from '../../../contexts/EditModeContext'
import { EditModeFloatingButton } from '../EditModeFloatingButton'

// The site's pages are one set for every union. The API lets a super admin, or
// someone holding page_content.manage through a union or conference assignment,
// change them (acs-backend routes/admin/page-content.js, changesSitePages).
// Church admins hold page_content.manage too, so they got the edit button, made
// their changes, and Save failed with "Only a union or conference administrator
// can change site pages".
//
// What must hold: the edit button shows only to someone the API lets save.

// /api/auth/is-auth as the API answers it: the permissions and role of the
// caller's highest live assignment, or '*' and level 'system' for a super admin.
const role = (name: string, level: string) => ({ id: `r-${name}`, name, displayName: name, level })
const CALLERS = {
  superAdmin: { permissions: ['*'], role: role('super_admin', 'system') },
  unionAdmin: { permissions: ['page_content.manage'], role: role('union_admin', 'union') },
  conferenceAdmin: { permissions: ['page_content.manage'], role: role('conference_admin', 'conference') },
  churchAdmin: { permissions: ['page_content.manage'], role: role('church_admin', 'church') },
  conferenceViewer: { permissions: ['churches.read'], role: role('conference_viewer', 'conference') },
}

function signInAs(caller: keyof typeof CALLERS) {
  localStorage.setItem('acs_token', 'token')
  server.use(
    http.get('*/api/auth/is-auth', () =>
      HttpResponse.json({
        success: true,
        data: {
          user: { id: 'u1', name: 'Someone', email: 'someone@example.invalid', verified: true },
          ...CALLERS[caller],
        },
      })
    )
  )
}

function SignedIn() {
  const { isAuthenticated } = useAuth()
  return isAuthenticated ? <span>signed in</span> : null
}

async function renderSite() {
  render(
    <AuthProvider>
      <EditModeProvider>
        <SignedIn />
        <EditModeFloatingButton />
      </EditModeProvider>
    </AuthProvider>
  )
  await screen.findByText('signed in')
}

describe('site page edit button', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
  })

  it.each(['superAdmin', 'unionAdmin', 'conferenceAdmin'] as const)('shows to a %s', async (caller) => {
    signInAs(caller)
    await renderSite()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Enter edit mode' })).toBeInTheDocument())
  })

  it.each(['churchAdmin', 'conferenceViewer'] as const)('does not show to a %s', async (caller) => {
    signInAs(caller)
    await renderSite()
    expect(screen.queryByRole('button', { name: 'Enter edit mode' })).toBeNull()
  })
})
