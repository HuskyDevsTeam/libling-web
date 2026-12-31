import React from 'react'
import styles from './page.module.css'
import { dict } from '@/app/utils'
import { formatPropertyRef } from '@/app/utils/propertyRef'
import { findPropertyType, indexProperty } from '@/server/data'
import InnerNav from '@/app/components/innerNav'
import { poppinsMedium } from '@/app/fonts'
import { rentPaymentPeriods } from '@/app/utils/data'
import PropertyCard from '@/app/components/propertyCard'
import Pagination from '@/app/components/pagination'
import ImmoSortSelect, { type ImmoSortOption } from '@/app/components/immoSortSelect'
import { dataTranslate } from '@/app/interfaces'
import type { IPropertyOrderBy } from '@/app/interfaces/models'

interface ISearch {
    params: Promise<{
        lang: "es" | "en" | "fr"
    }>,
    searchParams: Promise<{ [key: string]: string | string[] | undefined }>

}

const SORT_ORDER: Record<ImmoSortOption, IPropertyOrderBy> = {
    newest: { id: 'desc' },
    price_asc: { price: 'asc' },
    price_desc: { price: 'desc' },
    area_desc: { area: 'desc' },
}

const parseSort = (raw: string | string[] | undefined): ImmoSortOption => {
    if (typeof raw === 'string' && raw in SORT_ORDER) return raw as ImmoSortOption
    return 'newest'
}

const Search: React.FC<ISearch> = async props => {
    const searchParams = await props.searchParams;
    const params = await props.params;

    const {
        lang
    } = params;

    const parsePositiveInt4 = (v: string | string[] | undefined) => {
        if (typeof v !== 'string' || !/^\d{1,10}$/.test(v)) return undefined
        const n = Number(v)
        return n > 0 && n <= 2_147_483_647 ? n : undefined
    }
    const rawAddress = typeof searchParams?.address === 'string' ? searchParams.address.trim().slice(0, 150) : undefined
    const sort = parseSort(searchParams?.sort)
    const filters = {
        type: searchParams?.type === '1' || searchParams?.type === 'true',
        propertyTypeId: parsePositiveInt4(searchParams?.propertyType),
        address: rawAddress || undefined,
        active: true,
    }
    const parsedPage = parsePositiveInt4(searchParams?.page)
    const page = parsedPage ? Math.min(parsedPage, 100_000) : undefined
    const glosaryData = dict[lang].data
    const propertyType = filters.propertyTypeId ? await findPropertyType(filters.propertyTypeId) : null
    const propertyTypeName = propertyType && propertyType.name in glosaryData ? glosaryData[propertyType.name as dataTranslate] : null
    const response = await indexProperty(filters, SORT_ORDER[sort], page, undefined, true, 'card')
    const properties = response.data
    const pagination = response.meta
    const glosary = dict[lang].immo
    const glosaryNav = dict[lang].navbar
    const glosaryAdmin = dict[lang].adminProperties
    const baseQuery = new URLSearchParams('')
    baseQuery.set('type', searchParams?.type?.toString() || '')
    baseQuery.set('propertyType', searchParams?.propertyType?.toString() || '')
    baseQuery.set('address', searchParams?.address?.toString() || '')

    const urlQuery = new URLSearchParams(baseQuery.toString())
    if (sort !== 'newest') urlQuery.set('sort', sort)

    return (<>
        <InnerNav text={glosary.backSearch} />
        <div className={styles.container}>
            <div className={styles.headerRow}>
                <div className={styles.titleContainer}>
                    <h1 className={styles.title} style={poppinsMedium.style}>{`${propertyTypeName || glosaryNav.admin_1} ${glosary.miniatureConector} ${filters.type ? glosaryAdmin.formLabelSale.toLowerCase() : glosaryAdmin.formLabelRent.toLowerCase()} ${filters.address ? glosary.altConector : ''} ${filters.address ? filters.address : ''}`}</h1>
                    <span className={styles.subtitle}>{`${pagination.totalData} ${glosary.results} - ${glosary.page} ${pagination.page}`}</span>
                </div>
                <ImmoSortSelect
                    value={sort}
                    baseQuery={baseQuery.toString()}
                    label={glosary.sortByLabel}
                    options={{
                        newest: glosary.sortNewest,
                        price_asc: glosary.sortPriceAsc,
                        price_desc: glosary.sortPriceDesc,
                        area_desc: glosary.sortAreaDesc,
                    }}
                />
            </div>
            <div className={styles.cardContainer}>
                {
                    properties.map((el, index) => (
                        <PropertyCard key={index} slug={el.slug} refCode={formatPropertyRef(el.id)} location={el.country.name} currency={el.currency.symbol} price={el.price} frecuency={!el.type && el.frecuency ? rentPaymentPeriods.find(element => el.frecuency?.toString() === element.key.toString())?.value : undefined} subtitle={`${el.propertyType.name in glosaryData ? glosaryData[el.propertyType.name as dataTranslate] : el.propertyType.name} ${glosary.miniatureConector} ${el.type ? glosaryAdmin.formLabelSale.toLocaleLowerCase() : glosaryAdmin.formLabelRent.toLocaleLowerCase()}`} area={`${el.area} m${"\u00B2"}`} bedrooms={el.bedrooms?.toString()} bathrooms={el.bathrooms?.toString()} thumbnail={(el.thumbnailWebp || el.thumbnail)?.toString()} />
                    ))
                }
            </div>
            <Pagination pagination={pagination} searchParams={urlQuery.toString()} url={'/immo/search'} />
        </div>
    </>
    )
}

export default Search