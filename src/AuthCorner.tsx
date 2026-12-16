import { Show, SignInButton, UserButton } from '@clerk/react'

export function AuthCorner() {
  return (
    <div className="auth-corner">
      <Show when="signed-out">
        <SignInButton mode="modal">
          <button type="button" className="export-button">Anmelden</button>
        </SignInButton>
      </Show>
      <Show when="signed-in">
        <UserButton />
      </Show>
    </div>
  )
}
