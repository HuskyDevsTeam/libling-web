import React from 'react'
import styles from './page.module.css'
import { dict } from '@/app/utils'
import { IPage } from '../layout'
import { FiHome } from 'react-icons/fi'
import { poppinsMedium } from '@/app/fonts'
import Link from 'next/link'
import { Button } from '@/app/components/admin/button'
import PropertyList from '@/app/components/admin/propertyList'
import { getCountries, getPropertyTypes, indexProperty } from '@/server/data'
import { requirePanelPage } from '@/server/guard'
import { canManageProperties } from '@/app/utils/roles'

const Properties: React.FC<IPage> = async props => {
  const params = await props.params;

  const {
    lang
  } = params;
  const user = await requirePanelPage(params.lang, "VIEWER")
  const canEdit = canManageProperties(user.role)

  const glosary = dict[lang]?.adminProperties
  const glosaryNav = dict[lang]?.adminNav
  const [properties, propertyTypes, countries] = await Promise.all([
    indexProperty(undefined, undefined, undefined, undefined, false, 'admin'),
    getPropertyTypes(),
    getCountries(),
  ])
  return (<>
    <div className={styles.titleBar}>
      <h1 className={styles.titleBarTitle} style={poppinsMedium.style}>{glosaryNav.propertiesTitle}</h1>
      <div className={styles.breadcrumsContainer}>
        <Link href={'/admin/dashboard'}>
          <span className={styles.breadcrumsLink}>{glosaryNav.dashboardTitle}</span>
        </Link>
        <span className={styles.breadcrumsText}>/</span>
        <span className={styles.breadcrumsText}>{glosaryNav.propertiesTitle}</span>
      </div>
    </div>
    <section className={styles.section}>
      {
        properties.data?.length <= 0
          ?

          <div className={styles.card}>
            <article className={styles.cardContent}>
              <div className={styles.emptyContainer}>
                <FiHome className={styles.emptyIcon} />
                <div className={styles.emptyText}>
                  <span className={styles.emptyTitle} style={poppinsMedium.style}>{glosary.indexEmptyListTitle}</span>
                  <span className={styles.emptyDescription}>{glosary.indexEmptyListDescription}</span>
                </div>
                {canEdit && <Button title={glosary.formButtonRegister} goTo={'/admin/properties/create'} type='main' />}
              </div>
            </article>

          </div>
          :
          <PropertyList
            initialData={properties.data}
            metaData={properties.meta}
            lang={lang}
            canEdit={canEdit}
            propertyTypes={(propertyTypes ?? []).map((t) => ({ id: t.id, name: t.name }))}
            countries={(countries ?? []).map((c) => ({ id: c.id, name: c.name }))}
          />
      }

    </section>
  </>
  )
}

export default Properties