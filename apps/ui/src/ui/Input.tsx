import { controlAttributes, type ControlAttributes } from './controlAttributes'
import type {ComponentProps} from 'react'

type FieldLabel =
  | {wrapped:true; id?:string; 'aria-label'?:string}
  | {wrapped?:false; id:string; 'aria-label'?:string}
  | {wrapped?:false; id?:string; 'aria-label':string}

type FieldProps = ControlAttributes & Pick<ComponentProps<'input'>, 'ref' | 'name' | 'onChange' | 'onFocus' |
  'onBlur' | 'onKeyDown' | 'disabled' | 'required' | 'placeholder' | 'spellCheck' |
  'inputMode' | 'step' | 'title' | 'autoComplete' | 'aria-describedby' | 'aria-invalid' | 'min' | 'max' |
  'value' | 'defaultValue' | 'readOnly'> & FieldLabel

/** Campo simples com label associado ou aria-label. Para pesquisa em opções use SearchChoice. */
export function Input({type='text', variant, wrapped: _wrapped, ...props}:FieldProps & (
  | {type?:'text'|'search'|'number'|'url'; variant?:never}
  | {type:'search'; variant:'compact'|'embedded'}
  | {type?:'text'; variant:'shortcut'; readOnly:true}
)){
  return <input {...controlAttributes(props)} type={type} data-field="input" data-variant={variant}/>
}

/** Lista curta. Vincule um label por id, envolva o campo ou forneça aria-label. */
export function Select(props: ControlAttributes & Pick<ComponentProps<'select'>, 'id'|'name'|'title'|'aria-label'|
  'aria-describedby'|'aria-invalid'|'autoComplete'|'spellCheck'|'value'|'onChange'|'onKeyDown'|
  'disabled'|'required'|'children'|'ref'>) {
  return <select {...controlAttributes(props)} data-field="select"/>
}

/** Envolva o controle e o texto em label. Agrupe alternativas pelo mesmo name. */
export function Check({type='checkbox', ...props}: ControlAttributes & Pick<ComponentProps<'input'>, 'id'|'checked'|
  'value'|'onChange'|'disabled'|'aria-label'|'aria-describedby'|'ref'> &
  ({type?:'checkbox';name?:string} | {type:'radio';name:string})) {
  return <input {...controlAttributes(props)} type={type} data-field="check"/>
}

/** Texto de várias linhas. Atalhos específicos permanecem com o formulário. */
export function Textarea({variant, wrapped: _wrapped, ...props}: ControlAttributes & FieldLabel & {variant?:'compact'} & Pick<ComponentProps<'textarea'>,
  'rows'|'placeholder'|'value'|'onChange'|'onKeyDown'|'disabled'|'required'|'ref'|
  'aria-describedby'|'aria-invalid'|'spellCheck'|'readOnly'>) {
  return <textarea {...controlAttributes(props)} data-field="textarea" data-variant={variant}/>
}
