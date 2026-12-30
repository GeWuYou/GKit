export type AuthenticationState = 'anonymous' | 'authenticated'

export type AccessDenialReason = 'authentication-required' | 'insufficient-permission'

export interface AccessSnapshot<TAbility extends string = string> {
  readonly authentication: AuthenticationState
  readonly abilities: readonly TAbility[]
}

export interface AccessRequirement<TAbility extends string = string> {
  /**
   * Whether an authenticated session is required.
   * Defaults to `true` (deny-by-default for anonymous snapshots) unless explicitly set to `false`
   * with no `allOf` / `anyOf` ability constraints.
   */
  readonly authenticated?: boolean
  /** Every listed ability must be present on the authenticated snapshot. */
  readonly allOf?: readonly TAbility[]
  /** At least one listed ability must be present on the authenticated snapshot. An explicit empty array denies access. */
  readonly anyOf?: readonly TAbility[]
}

export type AccessDecision = Readonly<{ allowed: true }> | Readonly<{ allowed: false; reason: AccessDenialReason }>

export const ANONYMOUS_ACCESS_SNAPSHOT: AccessSnapshot<never> = Object.freeze({
  authentication: 'anonymous',
  abilities: Object.freeze([]),
})

export function createAnonymousAccessSnapshot<TAbility extends string = string>(): AccessSnapshot<TAbility> {
  return ANONYMOUS_ACCESS_SNAPSHOT
}

/**
 * Pure, deny-by-default generic access evaluator supporting `authenticated`, `allOf`, and `anyOf`
 * constraints without coupling to any router or state store.
 */
export function evaluateAccessRequirement<TAbility extends string = string>(
  snapshot: AccessSnapshot<TAbility> | null | undefined,
  requirement: AccessRequirement<TAbility> | null | undefined,
): AccessDecision {
  const effectiveSnapshot: AccessSnapshot<TAbility> = snapshot ?? ANONYMOUS_ACCESS_SNAPSHOT
  const isAuthenticated = effectiveSnapshot.authentication === 'authenticated'

  if (!requirement) {
    return {
      allowed: false,
      reason: isAuthenticated ? 'insufficient-permission' : 'authentication-required',
    }
  }

  const allOf = requirement.allOf ?? []
  const hasAnyOf = requirement.anyOf !== undefined
  const anyOf = requirement.anyOf ?? []
  const hasAbilityConstraint = allOf.length > 0 || hasAnyOf
  const requiresAuthentication = requirement.authenticated !== false || hasAbilityConstraint

  if (!requiresAuthentication) {
    return { allowed: true }
  }

  if (!isAuthenticated) {
    return { allowed: false, reason: 'authentication-required' }
  }

  const granted = new Set<TAbility>(effectiveSnapshot.abilities)

  if (hasAnyOf && !anyOf.some((ability) => granted.has(ability))) {
    return { allowed: false, reason: 'insufficient-permission' }
  }

  for (const ability of allOf) {
    if (!granted.has(ability)) {
      return { allowed: false, reason: 'insufficient-permission' }
    }
  }

  return { allowed: true }
}

/**
 * Evaluates a list of stacked access requirements (e.g. matched nested routes).
 * Denies by default when the requirement list is empty; otherwise every requirement must pass.
 */
export function evaluateAccessRequirements<TAbility extends string = string>(
  snapshot: AccessSnapshot<TAbility> | null | undefined,
  requirements: readonly AccessRequirement<TAbility>[] | null | undefined,
): AccessDecision {
  const effectiveSnapshot: AccessSnapshot<TAbility> = snapshot ?? ANONYMOUS_ACCESS_SNAPSHOT
  if (!requirements || requirements.length === 0) {
    return {
      allowed: false,
      reason:
        effectiveSnapshot.authentication === 'authenticated' ? 'insufficient-permission' : 'authentication-required',
    }
  }

  for (const requirement of requirements) {
    const decision = evaluateAccessRequirement(effectiveSnapshot, requirement)
    if (!decision.allowed) return decision
  }

  return { allowed: true }
}
