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

interface PropertiesPageProps extends IPage {
  searchParams?: Promise<Record<string, string | string[] | undefined>>
}

const firstParam = (val: string | string[] | undefined) => (Array.isArray(val) ? val[0] : val)

const Properties: React.FC<PropertiesPageProps> = async props => {
  const params = await props.params;
  const sp = (await props.searchParams) ?? {};

  const {
    lang
  } = params;
  const user = await requirePanelPage(params.lang, "VIEWER")
  const canEdit = canManageProperties(user.role)

  const tabParam = firstParam(sp.tab)
  const statusParam = firstParam(sp.status)
  const initialTab = tabParam === 'sale' ? 1 : tabParam === 'rent' ? 2 : 0
  const initialStatus: 'all' | 'active' | 'draft' =
    statusParam === 'active' ? 'active' : statusParam === 'draft' ? 'draft' : 'all'

  const initialFilters = {
    ...(initialTab === 1 ? { type: true } : initialTab === 2 ? { type: false } : {}),
    ...(initialStatus === 'active' ? { active: true } : initialStatus === 'draft' ? { active: false } : {}),
  }
  const hasInitialFilters = initialTab !== 0 || initialStatus !== 'all'

  const glosary = dict[lang]?.adminProperties
  const glosaryNav = dict[lang]?.adminNav
  const [properties, propertyTypes, countries] = await Promise.all([
    indexProperty(hasInitialFilters ? initialFilters : undefined, undefined, undefined, undefined, false, 'admin'),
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
        properties.data?.length <= 0 && !hasInitialFilters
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
            initialTab={initialTab}
            initialStatus={initialStatus}
          />
      }

    </section>
  </>
  )
}

export default Properties