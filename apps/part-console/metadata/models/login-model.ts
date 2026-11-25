import { defineModel } from '@migaia/part-host'

/** Login form validation model enforcing email format and minimum password length. */
export default defineModel({
  fields: {
    loginEmail: {
      type: 'string',
      label: 'Email',
      default: '',
      required: true,
      pattern: '^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$',
      message: 'Enter a valid email address'
    },
    loginPassword: {
      type: 'string',
      label: 'Password',
      default: '',
      required: true,
      minLength: 6,
      message: 'Password must be at least 6 characters'
    }
  }
})
