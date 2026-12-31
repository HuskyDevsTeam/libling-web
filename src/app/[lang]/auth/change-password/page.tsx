'use client'
import React, { useEffect, useState, use } from 'react';
import { Formik, Form, FormikHelpers } from 'formik';
import * as Yup from 'yup';
import { dict } from '@/app/utils';
import CustomToast from '@/app/components/toast';
import { toast } from 'react-toastify';
import styles from './page.module.css'
import { Button } from '@/app/components/admin/button';
import LogoSVG from '@/app/components/icons/logoSVG';
import { poppinsMedium, poppinsRegular } from '@/app/fonts';
import { InputPassword } from '@/app/components/admin/inputPassword';
import { useRouter, useSearchParams } from 'next/navigation';
import { AxiosRequestConfig } from 'axios';
import { useAuthFetch } from '@/hooks/useFetch';
import { FiAlertCircle, FiCheckCircle } from 'react-icons/fi';

interface IValues {
    password: string
    passwordConfirmation: string
}

const INVALID_COPY = {
    es: { title: 'Enlace inválido o caducado', subtitle: 'Este enlace ya fue usado o expiró (30 min). Solicita uno nuevo para restablecer tu contraseña.', cta: 'Solicitar nuevo enlace' },
    en: { title: 'Invalid or expired link', subtitle: 'This link has already been used or expired (30 min). Request a new one to reset your password.', cta: 'Request new link' },
    fr: { title: 'Lien invalide ou expiré', subtitle: 'Ce lien a déjà été utilisé ou a expiré (30 min). Demandez un nouveau lien pour réinitialiser votre mot de passe.', cta: 'Demander un nouveau lien' },
} as const

const ChangePassword = (props: { params: Promise<{ lang: "es" | "en" | "fr" }> }) => {
    const params = use(props.params);
    const lang = params.lang
    const glosary = dict[lang]?.auth
    const glosaryNav = dict[lang]?.adminNav
    const router = useRouter()
    const token = useSearchParams().get('token')
    const authFetch = useAuthFetch()
    const [success, setSuccess] = useState(false)
    const [tokenState, setTokenState] = useState<'checking' | 'valid' | 'invalid'>(token ? 'checking' : 'invalid')
    const options: AxiosRequestConfig<any> = {
        headers: {
            token
        }
    }

    useEffect(() => {
        if (!token) return
        let cancelled = false
        fetch('/api/auth/check-password', {
            method: 'POST',
            headers: { token },
        })
            .then((res) => {
                if (!cancelled) setTokenState(res.ok ? 'valid' : 'invalid')
            })
            .catch(() => {
                if (!cancelled) setTokenState('invalid')
            })
        return () => { cancelled = true }
    }, [token])

    const validationSchema = Yup.object({
        password: Yup.string().required(glosary.login_password_required)
            .min(8, glosaryNav.passwordMin)
            .test('max-bytes', glosaryNav.passwordMax, (value) => new TextEncoder().encode(value || '').length <= 72),
        passwordConfirmation: Yup.string().required(glosary.login_password_confirmation_required).nonNullable()
            .oneOf([Yup.ref('password')], glosary.login_password_confirmation_required)
    });
    const handleSubmit = async (values: IValues, { setSubmitting }: FormikHelpers<IValues>) => {
        try {
            await authFetch({
                endpoint: 'change-password',
                formData: values,
                options
            })
            setSuccess(true)
        } catch (e) {
            console.error(e)
            toast.error(<CustomToast type='error' title='Error' content={glosary.error_default} />, { theme: 'colored', icon: false, style: { backgroundColor: '#FF4444', maxWidth: 450, padding: 24, borderRadius: 10 } })
        } finally {
            setSubmitting(false)
        }
    }

    const invalidCopy = INVALID_COPY[lang] ?? INVALID_COPY.es

    return (
        <section className={styles.section}>
            <LogoSVG />
            {
                success
                    ?
                    <div className={styles.card}>
                        <div className={styles.cardHeader}>
                            <FiCheckCircle className={styles.icon} />
                            <h2 className={styles.title} style={poppinsMedium.style}>{glosary.email_set_title}</h2>
                            <h4 className={styles.subtitle} style={poppinsRegular.style}>{glosary.email_set_subtitle}</h4>
                        </div>
                        <Button title={glosary.formButtonContinue} type='text' onClick={() => { router.push(`/${lang}/auth/login`) }} />
                    </div>
                    :
                    tokenState === 'invalid'
                        ?
                        <div className={styles.card} data-testid="reset-token-invalid">
                            <div className={styles.cardHeader}>
                                <FiAlertCircle className={styles.icon} />
                                <h2 className={styles.title} style={poppinsMedium.style}>{invalidCopy.title}</h2>
                                <h4 className={styles.subtitle} style={poppinsRegular.style}>{invalidCopy.subtitle}</h4>
                            </div>
                            <Button title={invalidCopy.cta} onClick={() => { router.push(`/${lang}/auth/forgot-password`) }} />
                            <Button title={glosary.formButtonOrLogin} type='text' onClick={() => { router.push(`/${lang}/auth/login`) }} />
                        </div>
                        :
                        <div className={styles.card}>
                            <div className={styles.cardHeader}>
                                <h2 className={styles.title} style={poppinsMedium.style}>{glosary.change_password_title}</h2>
                                <h4 className={styles.subtitle} style={poppinsRegular.style}>{glosary.change_password_subtitle}</h4>
                            </div>
                            <Formik
                                initialValues={{ password: '', passwordConfirmation: '' }}
                                validationSchema={validationSchema}
                                onSubmit={handleSubmit}
                            >
                                {({ isSubmitting, values, handleChange, errors, touched }) => (
                                    <Form className={styles.form}>

                                        <InputPassword label={glosary.login_password} placeholder={glosary.login_placeholder} value={values.password} onChange={handleChange('password')} error={errors.password} touched={touched.password} name='password' />
                                        <InputPassword label={glosary.login_password_confirm} placeholder={glosary.login_placeholder} value={values.passwordConfirmation} onChange={handleChange('passwordConfirmation')} error={errors.passwordConfirmation} touched={touched.passwordConfirmation} name='passwordConfirmation' />
                                        <Button title={glosary.formButtonChangePassword} loading={isSubmitting || tokenState === 'checking'} submit={true} />
                                        <Button title={glosary.formButtonOrLogin} type='text' onClick={() => { router.push(`/${lang}/auth/login`) }} />
                                    </Form>
                                )}
                            </Formik>
                        </div>
            }
        </section>
    );
}

export default ChangePassword;