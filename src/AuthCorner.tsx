import { Show, SignInButton, UserButton, useUser } from '@clerk/react'

export function AuthCorner() {
  const { user } = useUser()
  const role = (user?.publicMetadata as Record<string, unknown> | undefined)?.role
  const isAdmin = role === 'admin'
  return (
    <div className="auth-corner">
      <Show when="signed-out">
        <SignInButton mode="modal">
          <button type="button" className="export-button">Anmelden</button>
        </SignInButton>
      </Show>
      <Show when="signed-in">
        <UserButton />
        {isAdmin && <a className="export-button" href="/dashboard">Dashboard</a>}
      </Show>
    </div>
  )
}
