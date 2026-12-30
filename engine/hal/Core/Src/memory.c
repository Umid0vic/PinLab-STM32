/* Freestanding helpers for aggregate initialization and structure copies. */
#include <stddef.h>
#include <stdint.h>

void *memset(void *dst, int c, size_t count) {
    volatile unsigned char *p = dst;
    while (count--) *p++ = (unsigned char)c;
    return dst;
}
void *memcpy(void *dst, const void *src, size_t count) {
    volatile unsigned char *p = dst;
    const unsigned char *q = src;
    while (count--) *p++ = *q++;
    return dst;
}
void *memmove(void *dst, const void *src, size_t count) {
    volatile unsigned char *p = dst;
    const unsigned char *q = src;
    if ((uintptr_t)p < (uintptr_t)q) return memcpy(dst, src, count);
    while (count) { --count; p[count] = q[count]; }
    return dst;
}

/* ARM EABI names emitted for aggregate initialization and aligned copies. */
void __aeabi_memcpy(void *dst, const void *src, size_t count) {
    memcpy(dst, src, count);
}
void __aeabi_memmove(void *dst, const void *src, size_t count) {
    memmove(dst, src, count);
}
void __aeabi_memset(void *dst, size_t count, int value) {
    memset(dst, value, count);
}
void __aeabi_memclr(void *dst, size_t count) {
    memset(dst, 0, count);
}

#define ALIGNED_VARIANTS(fn) \
    extern __typeof__(fn) fn##4 __attribute__((alias(#fn))); \
    extern __typeof__(fn) fn##8 __attribute__((alias(#fn)))
ALIGNED_VARIANTS(__aeabi_memcpy);
ALIGNED_VARIANTS(__aeabi_memmove);
ALIGNED_VARIANTS(__aeabi_memset);
ALIGNED_VARIANTS(__aeabi_memclr);
