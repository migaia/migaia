import { defineForm } from '@migaia/part-host'

/** Login form validation contract enforcing required email format and minimum password length. */
export default defineForm({
  store: 'session',
  onSubmit: 'auth-action',
  fields: [
    {
      name: 'loginEmail',
      label: 'Email',
      defaultValue: '',
      rules: {
        required: 'Email is required',
        pattern: {
          value: '^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$',
          message: 'Enter a valid email address'
        }
      }
    },
    {
      name: 'loginPassword',
      label: 'Password',
      defaultValue: '',
      rules: {
        required: 'Password is required',
        minLength: { value: 6, message: 'Password must be at least 6 characters' }
      }
    }
  ]
})
