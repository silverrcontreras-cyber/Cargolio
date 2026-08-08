export type PasswordStrength = 'Weak' | 'Fair' | 'Good' | 'Strong' | 'Very Strong';

export interface PasswordValidationResult {
  valid: boolean;
  errors: string[];
  strength: PasswordStrength;
  strengthScore: number;
}

const COMMON_PASSWORDS: string[] = [
  'password', 'password123', '123456789', '12345678', 'qwerty123',
  'abc12345', 'letmein123', 'welcome123', 'admin12345', 'password1',
  'iloveyou12', 'monkey1234', 'dragon1234', 'master1234', 'football12',
  'baseball12', 'superman12', 'batman1234', 'trustno123', 'passw0rd123',
  'p@ssw0rd12', 'p@ssword12', 'changeme12', 'welcome1!', 'password!',
  'qwerty!23', 'asdf1234!a', '1qaz2wsx!q', 'zaq1zaq1!a', 'starwars12',
];

export const PASSWORD_POLICY = {
  minLength: 12,
  requireUppercase: true,
  requireLowercase: true,
  requireNumber: true,
  requireSpecial: true,
  specialChars: '!@#$%^&*()_+-=[]{}|;:,.<>?/~`',
};

export function validatePassword(
  password: string,
  context?: { email?: string; firstName?: string; lastName?: string }
): PasswordValidationResult {
  const errors: string[] = [];

  if (password.length < PASSWORD_POLICY.minLength) {
    errors.push(`Password must be at least ${PASSWORD_POLICY.minLength} characters long.`);
  }
  if (PASSWORD_POLICY.requireUppercase && !/[A-Z]/.test(password)) {
    errors.push('Password must contain at least one uppercase letter.');
  }
  if (PASSWORD_POLICY.requireLowercase && !/[a-z]/.test(password)) {
    errors.push('Password must contain at least one lowercase letter.');
  }
  if (PASSWORD_POLICY.requireNumber && !/[0-9]/.test(password)) {
    errors.push('Password must contain at least one number.');
  }
  if (PASSWORD_POLICY.requireSpecial && !/[!@#$%^&*()_+\-=[\]{}|;:,.<>?/~`]/.test(password)) {
    errors.push('Password must contain at least one special character.');
  }

  // Common password check
  if (COMMON_PASSWORDS.some(cp => password.toLowerCase().includes(cp.toLowerCase()))) {
    errors.push('This password is too common. Please choose a more unique password.');
  }

  // Email check
  if (context?.email) {
    const emailLocalPart = context.email.split('@')[0]?.toLowerCase() ?? '';
    if (emailLocalPart.length >= 3 && password.toLowerCase().includes(emailLocalPart)) {
      errors.push('Password cannot contain your email address.');
    }
    if (password.toLowerCase().includes(context.email.toLowerCase())) {
      errors.push('Password cannot contain your email address.');
    }
  }

  // First/last name check
  if (context?.firstName && context.firstName.length >= 2) {
    if (password.toLowerCase().includes(context.firstName.toLowerCase())) {
      errors.push('Password cannot contain your first name.');
    }
  }
  if (context?.lastName && context.lastName.length >= 2) {
    if (password.toLowerCase().includes(context.lastName.toLowerCase())) {
      errors.push('Password cannot contain your last name.');
    }
  }

  const strengthScore = calculateStrengthScore(password);
  const strength = scoreToStrength(strengthScore);

  return {
    valid: errors.length === 0,
    errors,
    strength,
    strengthScore,
  };
}

function calculateStrengthScore(password: string): number {
  let score = 0;

  if (password.length >= 12) score += 1;
  if (password.length >= 16) score += 1;
  if (password.length >= 20) score += 1;

  if (/[a-z]/.test(password)) score += 1;
  if (/[A-Z]/.test(password)) score += 1;
  if (/[0-9]/.test(password)) score += 1;
  if (/[!@#$%^&*()_+\-=[\]{}|;:,.<>?/~`]/.test(password)) score += 1;

  // Variety bonus
  const uniqueChars = new Set(password).size;
  if (uniqueChars >= 8) score += 1;
  if (uniqueChars >= 12) score += 1;

  // Patterns penalty
  if (/(.)\1{2,}/.test(password)) score -= 1;
  if (/^(0123|1234|2345|3456|4567|5678|6789|abcd|bcde|cdef|qwer|asdf|zxcv)/i.test(password)) {
    score -= 1;
  }

  return Math.max(0, Math.min(score, 8));
}

function scoreToStrength(score: number): PasswordStrength {
  if (score <= 2) return 'Weak';
  if (score <= 4) return 'Fair';
  if (score <= 5) return 'Good';
  if (score <= 6) return 'Strong';
  return 'Very Strong';
}

export function strengthColor(strength: PasswordStrength): string {
  switch (strength) {
    case 'Weak': return 'bg-red-500';
    case 'Fair': return 'bg-amber-500';
    case 'Good': return 'bg-yellow-400';
    case 'Strong': return 'bg-emerald-500';
    case 'Very Strong': return 'bg-emerald-400';
  }
}

export function strengthTextColor(strength: PasswordStrength): string {
  switch (strength) {
    case 'Weak': return 'text-red-400';
    case 'Fair': return 'text-amber-400';
    case 'Good': return 'text-yellow-400';
    case 'Strong': return 'text-emerald-400';
    case 'Very Strong': return 'text-emerald-300';
  }
}

export function strengthBars(strength: PasswordStrength): number {
  switch (strength) {
    case 'Weak': return 1;
    case 'Fair': return 2;
    case 'Good': return 3;
    case 'Strong': return 4;
    case 'Very Strong': return 5;
  }
}
