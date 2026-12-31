'use client'
import Link from 'next/link'
import React from 'react'
import styles from './navbar.module.css'
import { poppinsMedium } from '../fonts'
import { dict } from '../utils'
import { LanguageSelector } from './languageSelector'
import LogoNavSVG from './icons/logoNavSVG'
import WhatsappIcon from '@/app/img/whatsapp.png'
import { CountrySelector } from './countrySelector'
import Image from 'next/image'
import { ICountry, ILang } from '../interfaces'
import Menu from './menu'
import { FiLogIn } from 'react-icons/fi'


export default function NavbarImmo({ lang, country }: ICountry & ILang) {
    const glosary = dict[lang]?.navbar
    return (
        <nav className={styles.navbarImmo}>
            <div className={styles.innernav}>
                <Link
                    href={`/${lang}/immo`}
                    className={styles.logoContainer}
                    aria-label="Libling Immo"
                    data-testid="immo-navbar-logo"
                >
                    <LogoNavSVG />
                </Link>
                <div className={styles.hiddenNav}>

                    <a href="#contact">
                        <div className={styles.textImageContainer}>
                            <Image src={WhatsappIcon} width={24} height={24} alt='contact' style={{ width: 24, height: 24 }} />
                        </div>
                    </a>
                    <Menu lang={lang} alt={true} />


                </div>
                <ul style={poppinsMedium.style}>
                    <CountrySelector country={country} lang={lang} />
                    <li><Link href={`/${lang}`} data-testid="immo-navbar-relocation">{'Libling relocation'}</Link></li>
                    <div className={styles.separator}>
                    </div>
                    <LanguageSelector lang={lang} />
                    <li>
                        <a href="#contact">
                            <div className={styles.textImageContainer}>
                                <span>
                                    {glosary.link_4}
                                </span>
                            </div>
                        </a>
                    </li>
                    <li>
                        <Link href={`/${lang}/auth/login`} style={{ display: 'flex', justifyContent: 'center', alignItems: 'center' }} aria-label={dict[lang]?.auth?.login_button || 'Login'}>
                            <FiLogIn className={styles.icon} />
                        </Link>
                    </li>
                </ul>
            </div>
        </nav>
    )
}
