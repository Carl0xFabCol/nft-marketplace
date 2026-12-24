// An H built like one of the niches of the façade: pediment, two pilasters and
// an arch below the crossbar. One drawing per size, each in a box of 64 x 64.
// The holes need fillRule="evenodd".

const BODY = "M1 20H25V23Q22 24 22 28V36H42V28Q42 24 39 23V20H63V23Q60 24 60 28V55Q60 59 64 60V64H39V60Q42 59 42 55V52A10 10 0 0 0 22 52V55Q22 59 25 60V64H0V60Q4 59 4 55V28Q4 24 1 23Z"

/** Next to the name, 24 to 32 px. */
export const LOGO = `M32 0 64 12V16H0V12ZM32 5 13.300 12H50.700Z${BODY}`

/** Carved or large: with a cornice and flutes. */
export const LOGO_DETAILED = `M32 0 64 12V15H62V17H2V15H0V12ZM32 5 13.300 12H50.700Z${BODY}M9 31A1 1 0 0 1 11 31V54H9ZM15 31A1 1 0 0 1 17 31V54H15ZM47 31A1 1 0 0 1 49 31V54H47ZM53 31A1 1 0 0 1 55 31V54H53Z`

/** Around 16 px, its edges on whole pixels. app/icon.svg uses the same path. */
export const LOGO_SMALL = "M32 0 64 12V16H0V12ZM4 20H20V36H44V20H60V60H64V64H44V56A12 12 0 0 0 20 56V64H0V60H4Z"
