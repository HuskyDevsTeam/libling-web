import { describe, expect, it } from 'vitest'
import { formatPrice } from '@/app/utils/price'

describe('formatPrice (formato europeo)', () => {
	it('formatea miles con punto y decimales con coma', () => {
		expect(formatPrice(0)).toBe('0')
		expect(formatPrice(950)).toBe('950')
		expect(formatPrice(1250)).toBe('1.250')
		expect(formatPrice(250000)).toBe('250.000')
		expect(formatPrice(1250000)).toBe('1.250.000')
		expect(formatPrice(1250.5)).toBe('1.250,50')
		expect(formatPrice(99.95)).toBe('99,95')
		expect(formatPrice('1250000')).toBe('1.250.000')
	})

	it('devuelve cadena vacia en valores vacios o invalidos', () => {
		expect(formatPrice(null)).toBe('')
		expect(formatPrice(undefined)).toBe('')
		expect(formatPrice('')).toBe('')
		expect(formatPrice(Number.NaN)).toBe('')
	})
})
