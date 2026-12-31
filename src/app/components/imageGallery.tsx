'use client'
import React, { useState } from 'react'
import { IPropertyImage } from '../interfaces/models'
import styles from './imageGallery.module.css'
import placeholder from '@/app/img/placeholder_280x188.png'
import Image from 'next/image'

interface IImageGallery {
    images?: IPropertyImage[],
    thumbnail?: string | null
}

const ImageGallery: React.FC<IImageGallery> = ({ images, thumbnail }) => {
    const initialImage =
        images?.find(el => el.path === thumbnail || el.thumbPath === thumbnail)?.path ||
        images?.[0]?.path ||
        thumbnail ||
        null
    const [image, setImage] = useState<string | null>(initialImage)

    return (
        <div className={styles.container} data-testid="property-image-gallery">
            {!!images?.length && (
                <div className={styles.miniContainer}>
                    {images.map((el, index) => (
                        <Image
                            key={el.id ?? index}
                            onClick={() => { setImage(el.path) }}
                            src={el.thumbPath || el.path}
                            alt={`image${index}`}
                            className={el.path === image ? styles.miniSelected : styles.mini}
                            width={74}
                            height={74}
                        />
                    ))}
                </div>
            )}
            <div className={styles.bigImageStage} data-testid="property-main-image-stage">
                <Image
                    src={image || placeholder}
                    alt='bigImage'
                    fill
                    sizes='(max-width: 1024px) 100vw, 560px'
                    className={styles.bigImage}
                />
            </div>
        </div>
    )
}

export default ImageGallery