import React from 'react'

export default function ServicesLoading() {
    return (
        <div
            style={{
                minHeight: '70vh',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '16px',
                backgroundColor: '#EDF0F4',
                padding: '32px',
            }}
            role="status"
            aria-live="polite"
            data-testid="services-route-loader"
        >
            <span
                style={{
                    width: '44px',
                    height: '44px',
                    borderRadius: '50%',
                    border: '4px solid #1973FA26',
                    borderTopColor: '#1973FA',
                    animation: 'spin 0.8s linear infinite',
                }}
                aria-hidden="true"
            />
            <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>
    )
}
